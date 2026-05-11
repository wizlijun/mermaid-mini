import type { DomAdapter } from '../types';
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
export declare const sequenceLikeDom: DomAdapter;
