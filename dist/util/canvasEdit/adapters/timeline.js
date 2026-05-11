import { noopDom } from '../domAdapters';
// We extend the basic NodeInfo with timeline-specific metadata via a side map.
const metaMap = new WeakMap();
// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------
/** Slugify a section name into a stable node id */
function slugify(name) {
    return name
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '_')
        .replace(/^_+|_+$/g, '');
}
function isHeaderLine(line) {
    return /^\s*timeline\b/.test(line);
}
function isTitleLine(line) {
    return /^\s*title\b/.test(line);
}
/** Returns section name (without quotes) or null */
function parseSectionLine(line) {
    const m = line.match(/^\s*section\s+"?([^"]+)"?\s*$/);
    return m ? m[1].trim() : null;
}
/**
 * Parse a year+events line: `  2002 : LinkedIn : Facebook`
 * Returns { year, events } or null if it doesn't match.
 */
function parseYearLine(line) {
    const trimmed = line.trim();
    // Must not start with a keyword
    if (/^(timeline|title|section)\b/.test(trimmed))
        return null;
    if (!trimmed.includes(':'))
        return null;
    const parts = trimmed.split(':').map((p) => p.trim());
    if (parts.length < 2)
        return null;
    const year = parts[0];
    const events = parts.slice(1).filter((e) => e.length > 0);
    if (!year)
        return null;
    return { events, year };
}
function deleteLineRange(lineNo) {
    return { endCol: 0, endLine: lineNo + 1, startCol: 0, startLine: lineNo };
}
function detectIndent(source) {
    const lines = source.split('\n');
    for (const line of lines) {
        const m = line.match(/^(\s+)\S/);
        if (m)
            return m[1];
    }
    return '    ';
}
// ---------------------------------------------------------------------------
// extractIndex
// ---------------------------------------------------------------------------
function extractIndex(source) {
    const lines = source.split('\n');
    const nodes = new Map();
    const edges = [];
    const edgeCounts = new Map();
    let headerRange = { endCol: 0, endLine: 1, startCol: 0, startLine: 1 };
    let lastNonEmptyLine = 0;
    /** Id of the current section node (or '' for root) */
    let currentSectionId = '';
    function addNode(id, label, shape, lineNo) {
        const range = {
            endCol: lines[lineNo - 1].length,
            endLine: lineNo,
            startCol: 0,
            startLine: lineNo
        };
        const node = {
            declarationRange: range,
            id,
            label,
            referencedAtRanges: [],
            shape
        };
        nodes.set(id, node);
        return node;
    }
    function addEdge(fromId, toId, lineNo, edgeType = 'tree') {
        const key = `${fromId}->${toId}`;
        const idx = edgeCounts.get(key) ?? 0;
        edgeCounts.set(key, idx + 1);
        const lineText = lines[lineNo - 1];
        edges.push({
            edgeId: `${key}#${idx}`,
            edgeType,
            fromId,
            label: null,
            lineRange: { endCol: lineText.length, endLine: lineNo, startCol: 0, startLine: lineNo },
            toId
        });
    }
    for (let i = 0; i < lines.length; i++) {
        const line = lines[i];
        const lineNo = i + 1;
        if (line.trim().length > 0)
            lastNonEmptyLine = lineNo;
        if (isHeaderLine(line)) {
            headerRange = { endCol: line.length, endLine: lineNo, startCol: 0, startLine: lineNo };
            continue;
        }
        if (isTitleLine(line))
            continue;
        const sectionName = parseSectionLine(line);
        if (sectionName !== null) {
            const sectionId = slugify(sectionName);
            const node = addNode(sectionId, sectionName, 'section', lineNo);
            metaMap.set(node, { kind: 'section', lineNo });
            currentSectionId = sectionId;
            continue;
        }
        const yearParsed = parseYearLine(line);
        if (yearParsed) {
            const { events, year } = yearParsed;
            const yearId = year;
            // Year node
            const yearNode = addNode(yearId, year, 'year', lineNo);
            metaMap.set(yearNode, { kind: 'year', lineNo });
            // Edge: section → year (or implicit root → year)
            if (currentSectionId) {
                addEdge(currentSectionId, yearId, lineNo);
            }
            // Event nodes
            for (const event of events) {
                // Use a compound id to avoid clashes across years
                const eventId = `${yearId}__${slugify(event)}`;
                const eventNode = addNode(eventId, event, 'event', lineNo);
                metaMap.set(eventNode, { kind: 'event', lineNo, yearId });
                addEdge(yearId, eventId, lineNo);
            }
            continue;
        }
    }
    return {
        diagramHeaderRange: headerRange,
        edges,
        insertionPointLine: lastNonEmptyLine + 1,
        nodes
    };
}
// ---------------------------------------------------------------------------
// buildPatch helpers
// ---------------------------------------------------------------------------
function buildPatch(source, op) {
    // Unsupported ops first
    if (op.type === 'addEdgeLabel' ||
        op.type === 'changeEdgeType' ||
        op.type === 'changeShape' ||
        op.type === 'createEdge' ||
        op.type === 'deleteEdge') {
        throw new Error(`timeline adapter: op '${op.type}' not supported in timeline`);
    }
    const index = extractIndex(source);
    const lines = source.split('\n');
    const indent = detectIndent(source);
    switch (op.type) {
        // ------------------------------------------------------------------
        case 'createNodeAndEdge': {
            const parentId = op.fromId;
            const parentNode = index.nodes.get(parentId);
            if (!parentNode)
                throw new Error(`createNodeAndEdge: parentId '${parentId}' not found`);
            const meta = metaMap.get(parentNode);
            const label = op.newNodeLabel || 'New';
            if (meta?.kind === 'year') {
                // Append ` : label` to the year's line
                const lineNo = meta.lineNo;
                const lineText = lines[lineNo - 1];
                return [
                    {
                        description: `createNodeAndEdge: append event '${label}' to year '${parentId}'`,
                        range: {
                            endCol: lineText.length,
                            endLine: lineNo,
                            startCol: lineText.length,
                            startLine: lineNo
                        },
                        replacement: ` : ${label}`
                    }
                ];
            }
            if (meta?.kind === 'section') {
                // Insert a new year line below the section line
                const lineNo = meta.lineNo;
                return [
                    {
                        description: `createNodeAndEdge: insert new year under section '${parentId}'`,
                        range: {
                            endCol: 0,
                            endLine: lineNo + 1,
                            startCol: 0,
                            startLine: lineNo + 1
                        },
                        replacement: `${indent}New : ${label}\n`
                    }
                ];
            }
            // Fallback: append at end
            const sourceEndsWithNewline = source.endsWith('\n');
            const trailingNewline = sourceEndsWithNewline ? '' : '\n';
            const lastLine = lines.length;
            const insertRange = sourceEndsWithNewline
                ? { endCol: 0, endLine: lastLine, startCol: 0, startLine: lastLine }
                : {
                    endCol: lines[lastLine - 1].length,
                    endLine: lastLine,
                    startCol: lines[lastLine - 1].length,
                    startLine: lastLine
                };
            return [
                {
                    description: `createNodeAndEdge: append '${label}'`,
                    range: insertRange,
                    replacement: `${trailingNewline}${indent}New : ${label}\n`
                }
            ];
        }
        // ------------------------------------------------------------------
        case 'deleteNode': {
            const nodeId = op.nodeId;
            const node = index.nodes.get(nodeId);
            if (!node)
                throw new Error(`deleteNode: nodeId '${nodeId}' not found`);
            const meta = metaMap.get(node);
            if (meta?.kind === 'event') {
                // Rewrite the year line removing this event
                const yearId = meta.yearId ?? '';
                if (!yearId)
                    throw new Error(`deleteNode: event '${nodeId}' has no yearId`);
                const yearNode = index.nodes.get(yearId);
                if (!yearNode)
                    throw new Error(`deleteNode: year node '${yearId}' not found`);
                const yearMeta = metaMap.get(yearNode);
                const lineNo = yearMeta?.lineNo ?? yearNode.declarationRange.startLine;
                const lineText = lines[lineNo - 1];
                // Split on ' : ' and remove the event label
                const parts = lineText.split(':').map((p) => p.trim());
                // parts[0] = indent + year, parts[1..] = events
                const rawYear = lineText.match(/^(\s*\S+)/)?.[1] ?? parts[0];
                const eventLabel = node.label;
                const remainingEvents = parts.slice(1).filter((p) => p !== eventLabel);
                const newLineText = remainingEvents.length > 0 ? `${rawYear} : ${remainingEvents.join(' : ')}` : rawYear;
                return [
                    {
                        description: `deleteNode: remove event '${nodeId}' from year line`,
                        range: {
                            endCol: lineText.length,
                            endLine: lineNo,
                            startCol: 0,
                            startLine: lineNo
                        },
                        replacement: newLineText
                    }
                ];
            }
            if (meta?.kind === 'year') {
                // Delete the entire year line
                return [
                    {
                        description: `deleteNode: delete year line '${nodeId}'`,
                        range: deleteLineRange(meta.lineNo),
                        replacement: ''
                    }
                ];
            }
            if (meta?.kind === 'section') {
                // Delete the section line and all subsequent year lines until the next section / eof
                const sectionLineNo = meta.lineNo;
                // Find all year nodes that belong to this section
                const yearLineNos = [];
                for (const [, n] of index.nodes) {
                    const nm = metaMap.get(n);
                    if (nm?.kind === 'year') {
                        // A year belongs to this section if there is an edge section → year
                        const hasEdge = index.edges.some((e) => e.fromId === nodeId && e.toId === n.id);
                        if (hasEdge)
                            yearLineNos.push(nm.lineNo);
                    }
                }
                // Collect all line numbers to delete (descending for correct multi-patch order)
                const allLineNos = [sectionLineNo, ...yearLineNos].sort((a, b) => b - a);
                return allLineNos.map((ln) => ({
                    description: `deleteNode: delete section '${nodeId}' — line ${ln}`,
                    range: deleteLineRange(ln),
                    replacement: ''
                }));
            }
            throw new Error(`deleteNode: unknown node kind for '${nodeId}'`);
        }
        // ------------------------------------------------------------------
        case 'renameLabel': {
            const nodeId = op.nodeId;
            const node = index.nodes.get(nodeId);
            if (!node)
                throw new Error(`renameLabel: nodeId '${nodeId}' not found`);
            const meta = metaMap.get(node);
            const newLabel = op.newLabel;
            if (meta?.kind === 'year') {
                // Rewrite the year token at the start of the line
                const lineNo = meta.lineNo;
                const lineText = lines[lineNo - 1];
                const m = lineText.match(/^(\s*)(\S+)(.*)/);
                if (!m)
                    throw new Error(`renameLabel: cannot parse year line`);
                return [
                    {
                        description: `renameLabel: year '${nodeId}' -> '${newLabel}'`,
                        range: {
                            endCol: lineText.length,
                            endLine: lineNo,
                            startCol: 0,
                            startLine: lineNo
                        },
                        replacement: `${m[1]}${newLabel}${m[3]}`
                    }
                ];
            }
            if (meta?.kind === 'event') {
                // Rewrite the event label in the year line
                const yearId = meta.yearId ?? '';
                if (!yearId)
                    throw new Error(`renameLabel: event '${nodeId}' has no yearId`);
                const yearNode = index.nodes.get(yearId);
                if (!yearNode)
                    throw new Error(`renameLabel: year '${yearId}' not found`);
                const yearMeta = metaMap.get(yearNode);
                const lineNo = yearMeta?.lineNo ?? yearNode.declarationRange.startLine;
                const lineText = lines[lineNo - 1];
                const parts = lineText.split(':').map((p) => p.trim());
                const rawYear = lineText.match(/^(\s*\S+)/)?.[1] ?? parts[0];
                const eventLabel = node.label;
                const newParts = parts.slice(1).map((p) => (p === eventLabel ? newLabel : p));
                return [
                    {
                        description: `renameLabel: event '${nodeId}' -> '${newLabel}'`,
                        range: {
                            endCol: lineText.length,
                            endLine: lineNo,
                            startCol: 0,
                            startLine: lineNo
                        },
                        replacement: `${rawYear} : ${newParts.join(' : ')}`
                    }
                ];
            }
            if (meta?.kind === 'section') {
                // Rewrite the section line
                const lineNo = meta.lineNo;
                const lineText = lines[lineNo - 1];
                const m = lineText.match(/^(\s*section\s+)("?)([^"]+)("?)\s*$/);
                if (m) {
                    return [
                        {
                            description: `renameLabel: section '${nodeId}' -> '${newLabel}'`,
                            range: {
                                endCol: lineText.length,
                                endLine: lineNo,
                                startCol: 0,
                                startLine: lineNo
                            },
                            replacement: `${m[1]}${m[2]}${newLabel}${m[4]}`
                        }
                    ];
                }
                // Fallback: replace entire line
                const indentMatch = lineText.match(/^(\s*)/);
                const lineIndent = indentMatch ? indentMatch[1] : '';
                return [
                    {
                        description: `renameLabel: section '${nodeId}' -> '${newLabel}'`,
                        range: {
                            endCol: lineText.length,
                            endLine: lineNo,
                            startCol: 0,
                            startLine: lineNo
                        },
                        replacement: `${lineIndent}section ${newLabel}`
                    }
                ];
            }
            throw new Error(`renameLabel: unknown node kind for '${nodeId}'`);
        }
        default:
            throw new Error(`timeline adapter: op '${op.type}' not implemented`);
    }
}
// ---------------------------------------------------------------------------
// Adapter export
// ---------------------------------------------------------------------------
export const timelineAdapter = {
    buildPatch,
    canConnectArbitrary() {
        return false;
    },
    category: 'tree',
    diagramType: 'timeline',
    dom: noopDom,
    extractIndex,
    getAddChildOp(parentId) {
        return {
            fromId: parentId,
            newNodeId: `${parentId}__new`,
            newNodeLabel: 'New',
            newNodeShape: 'event',
            type: 'createNodeAndEdge'
        };
    },
    getEdgeTypes() {
        return [{ displayName: 'Group', key: 'tree', syntax: 'indent' }];
    },
    getNodeShapes() {
        return [
            { displayName: 'Event', key: 'event' },
            { displayName: 'Section', key: 'section' },
            { displayName: 'Year', key: 'year' }
        ];
    }
};
