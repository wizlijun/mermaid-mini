/**
 * DOM hit-testing for mermaid 11 sequence diagrams.
 *
 * ## Actual DOM structure (mermaid 11 / src/diagrams/sequence/svgDraw.js)
 *
 * ### Participants / actors
 * Each participant is rendered as a `<g>` element (appended via d3) that carries:
 *   - `data-et="participant"` (for box-style participants) or `data-et="life-line"` (for the
 *     vertical line itself; not a useful hit target)
 *   - `data-type="participant"` | `data-type="actor"` (stick-figure style)
 *   - `data-id="<ActorName>"` — the actual participant name from the diagram source
 *
 * The `<rect>` appended inside the group gets `class="actor actor-top"` (header row) or
 * `class="actor actor-bottom"` (footer row). The `<g>` wrapper itself gets a numeric id
 * `"root-<actorCnt>"` (optional, only when links are defined) — NOT the name.
 *
 * Therefore the reliable strategy is: select any element with `[data-et="participant"]` or
 * `[data-et="actor"]` (the group-level attribute for the stick-figure variant), walk up with
 * `closest('[data-id]')`, and read `data-id`.
 *
 * ### Message lines
 * Each message is a `<line class="messageLine0">` (solid) or `<line class="messageLine1">`
 * (dashed), with:
 *   - `data-et="message"`
 *   - `data-id="i<msgId>"` — opaque numeric id, NOT parseable back to source row
 *   - `data-from="<fromActorName>"`
 *   - `data-to="<toActorName>"`
 *
 * Because `data-from` and `data-to` carry the participant names, we CAN construct a
 * "fromId->toId" edge token, but we cannot distinguish multiple messages between the same
 * pair (no sequence index in the DOM). `extractEdgeId` therefore returns the `data-from` +
 * `data-to` pair without an index suffix and callers should treat it as "any message between
 * these two actors". This is a known limitation.
 */
export const sequenceLikeDom = {
    // Prefer the data-et attribute approach so the selector survives minor mermaid
    // class-name changes.  Fall back to the class-based selectors the spec listed
    // so that older mermaid builds still work.
    edgeSelector: 'line.messageLine0, line.messageLine1',
    nodeSelector: '[data-et="participant"], [data-et="actor"], g.actor, .actor-man, .actor-box',
    extractEdgeId(el) {
        // Message lines carry data-from / data-to — use those to build a best-effort id.
        // Multiple messages between the same pair are not disambiguated in the DOM, so we
        // return "from->to" without an index suffix. Callers that need precise edge identity
        // should fall back to source-code editing.
        const from = el.getAttribute('data-from');
        const to = el.getAttribute('data-to');
        if (from && to)
            return `${from}->${to}`;
        return null;
    },
    extractNodeId(el) {
        // Walk up to the nearest ancestor (or self) that carries data-id; that attribute
        // holds the participant/actor name as declared in the diagram source.
        const carrier = el.closest('[data-id]') ?? el;
        const dataId = carrier.getAttribute('data-id');
        if (dataId)
            return dataId;
        // Fallback: some mermaid themes may not emit data-id on the group. Try the
        // element id — mermaid uses "actor<N>" for the lifeline line element.
        const id = el.id;
        if (!id)
            return null;
        const m = id.match(/^actor[-_]?(.+)$/);
        return m ? m[1] : id;
    }
};
