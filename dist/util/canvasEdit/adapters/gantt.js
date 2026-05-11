import { noopDom } from '../domAdapters';
const metaMap = new WeakMap();
// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------
/** Slugify a string into a stable node id */
function slugify(name) {
    return name
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '_')
        .replace(/^_+|_+$/g, '');
}
const GANTT_KEYWORDS = new Set([
    'axisFormat',
    'dateFormat',
    'excludes',
    'gantt',
    'includes',
    'section',
    'tickInterval',
    'title',
    'todayMarker',
    'weekday'
]);
function isHeaderLine(line) {
    return /^\s*gantt\b/.test(line);
}
function isKeywordLine(line) {
    const trimmed = line.trim();
    if (trimmed.length === 0)
        return true;
    const firstWord = trimmed.split(/\s+/)[0];
    return GANTT_KEYWORDS.has(firstWord);
}
/** Returns section name or null */
function parseSectionLine(line) {
    const m = line.match(/^\s*section\s+(.+)$/);
    return m ? m[1].trim() : null;
}
/**
 * Parse a gantt task line of the form:
 *   Task name  :id, startDate, duration
 *   Task name  :after otherId, duration
 *   Task name  :crit, id, startDate, duration
 *   Task name  :duration          (no colon id portion is possible, but rare)
 *
 * Returns { label, id } or null if the line is not a task.
 */
function parseTaskLine(line, lineNo) {
    const trimmed = line.trim();
    if (trimmed.length === 0)
        return null;
    // Skip keyword-only lines (section, title, dateFormat, etc.)
    if (isKeywordLine(line))
        return null;
    const colonIdx = trimmed.indexOf(':');
    if (colonIdx === -1) {
        // No colon — treat the whole trimmed line as label with synthetic id
        return { id: `t_${lineNo}`, label: trimmed };
    }
    const label = trimmed.slice(0, colonIdx).trim();
    if (!label)
        return null;
    // Everything after the colon
    const afterColon = trimmed.slice(colonIdx + 1).trim();
    // Tokens are comma-separated; skip modifier keywords to find the actual id
    const tokens = afterColon.split(',').map((t) => t.trim());
    // Skip modifier keywords like 'crit', 'done', 'active' to find the actual id
    const MODIFIER_KEYWORDS = new Set(['active', 'crit', 'done', 'milestone']);
    let idToken = '';
    for (const token of tokens) {
        if (!MODIFIER_KEYWORDS.has(token) && token.length > 0) {
            idToken = token;
            break;
        }
    }
    // If the first non-modifier token starts with 'after ', it's a dependency reference,
    // not an explicit id → generate synthetic id
    if (!idToken || idToken.startsWith('after ')) {
        return { id: `t_${lineNo}`, label };
    }
    // If the token looks like a date (contains '-' or is numeric-date-like) it's not an id
    if (/^\d{4}-\d{2}-\d{2}/.test(idToken) || /^\d+[dwhmsy]$/.test(idToken)) {
        return { id: `t_${lineNo}`, label };
    }
    return { id: idToken, label };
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
    let currentSectionId = '';
    function addNode(id, label, shape, lineNo) {
        const lineText = lines[lineNo - 1];
        const range = {
            endCol: lineText.length,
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
        const sectionName = parseSectionLine(line);
        if (sectionName !== null) {
            const sectionId = `s_${slugify(sectionName)}`;
            const node = addNode(sectionId, sectionName, 'section', lineNo);
            metaMap.set(node, { kind: 'section', lineNo });
            currentSectionId = sectionId;
            continue;
        }
        // Skip pure keyword lines (title, dateFormat, etc.) — but NOT section (handled above)
        if (isKeywordLine(line))
            continue;
        const task = parseTaskLine(line, lineNo);
        if (task) {
            // Resolve id collisions: if this id already exists, make it synthetic
            const resolvedId = nodes.has(task.id) ? `t_${lineNo}` : task.id;
            const node = addNode(resolvedId, task.label, 'task', lineNo);
            metaMap.set(node, { kind: 'task', lineNo, sectionId: currentSectionId });
            if (currentSectionId) {
                addEdge(currentSectionId, resolvedId, lineNo);
            }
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
// buildPatch
// ---------------------------------------------------------------------------
function buildPatch(source, op) {
    if (op.type === 'addEdgeLabel' ||
        op.type === 'changeEdgeType' ||
        op.type === 'changeShape' ||
        op.type === 'createEdge' ||
        op.type === 'deleteEdge') {
        throw new Error(`gantt adapter: op '${op.type}' not supported in gantt`);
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
            if (meta?.kind !== 'section') {
                throw new Error(`createNodeAndEdge: parent '${parentId}' is not a section`);
            }
            const lineNo = meta.lineNo;
            // Insert new task line immediately after the section line
            return [
                {
                    description: `createNodeAndEdge: insert new task under section '${parentId}'`,
                    range: {
                        endCol: 0,
                        endLine: lineNo + 1,
                        startCol: 0,
                        startLine: lineNo + 1
                    },
                    replacement: `${indent}New task :auto, 7d\n`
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
            if (meta?.kind === 'task') {
                return [
                    {
                        description: `deleteNode: delete task '${nodeId}'`,
                        range: deleteLineRange(meta.lineNo),
                        replacement: ''
                    }
                ];
            }
            if (meta?.kind === 'section') {
                const sectionLineNo = meta.lineNo;
                // Collect task line numbers belonging to this section (descending order)
                const taskLineNos = [];
                for (const [, n] of index.nodes) {
                    const nm = metaMap.get(n);
                    if (nm?.kind === 'task' && nm.sectionId === nodeId) {
                        taskLineNos.push(nm.lineNo);
                    }
                }
                const allLineNos = [sectionLineNo, ...taskLineNos].sort((a, b) => b - a);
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
            if (meta?.kind === 'task') {
                const lineNo = meta.lineNo;
                const lineText = lines[lineNo - 1];
                const colonIdx = lineText.indexOf(':');
                if (colonIdx === -1) {
                    // No colon — replace entire trimmed content
                    const indentMatch = lineText.match(/^(\s*)/);
                    const lineIndent = indentMatch ? indentMatch[1] : '';
                    return [
                        {
                            description: `renameLabel: task '${nodeId}' -> '${newLabel}'`,
                            range: {
                                endCol: lineText.length,
                                endLine: lineNo,
                                startCol: 0,
                                startLine: lineNo
                            },
                            replacement: `${lineIndent}${newLabel}`
                        }
                    ];
                }
                // Replace label portion (before first colon), preserving indent and the rest
                const indentMatch = lineText.match(/^(\s*)/);
                const lineIndent = indentMatch ? indentMatch[1] : '';
                const afterColon = lineText.slice(colonIdx);
                return [
                    {
                        description: `renameLabel: task '${nodeId}' -> '${newLabel}'`,
                        range: {
                            endCol: lineText.length,
                            endLine: lineNo,
                            startCol: 0,
                            startLine: lineNo
                        },
                        replacement: `${lineIndent}${newLabel} ${afterColon}`
                    }
                ];
            }
            if (meta?.kind === 'section') {
                const lineNo = meta.lineNo;
                const lineText = lines[lineNo - 1];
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
            throw new Error(`gantt adapter: op '${op.type}' not implemented`);
    }
}
// ---------------------------------------------------------------------------
// Adapter export
// ---------------------------------------------------------------------------
export const ganttAdapter = {
    buildPatch,
    canConnectArbitrary() {
        return false;
    },
    category: 'tree',
    diagramType: 'gantt',
    dom: noopDom,
    extractIndex,
    getAddChildOp(parentId) {
        return {
            fromId: parentId,
            newNodeId: `${parentId}__new`,
            newNodeLabel: 'New task',
            newNodeShape: 'task',
            type: 'createNodeAndEdge'
        };
    },
    getEdgeTypes() {
        return [{ displayName: 'Group', key: 'tree', syntax: 'section' }];
    },
    getNodeShapes() {
        return [
            { displayName: 'Section', key: 'section' },
            { displayName: 'Task', key: 'task' }
        ];
    }
};
