import { tile } from "./tiles-ui.js";
import { tileName } from "../supabase/functions/_shared/tiles.js";

export function claimCard(claim, index, discard, selected, disabled) {
  const title = claim.kind === "pong" ? "Pong" : "Chow";
  const tiles = [
    ...claim.tiles.map((value) => ({ value, incoming: false })),
    { value: discard, incoming: true },
  ].sort((a, b) => a.value - b.value);
  const label =
    title +
    ": " +
    tiles
      .map(
        (t) =>
          tileName(t.value) + (t.incoming ? " from discard" : " from hand"),
      )
      .join(", ");
  const faces = tiles
    .map(
      (t) =>
        '<span class="claimPiece">' +
        tile(t.value, { mini: true }) +
        (t.incoming ? "<small>Discard</small>" : "") +
        "</span>",
    )
    .join("");
  return (
    '<button type="button" class="claimCard" data-action="preview-' +
    index +
    '" aria-label="' +
    label +
    '" aria-pressed="' +
    selected +
    '" ' +
    (disabled ? "disabled" : "") +
    "><strong>" +
    title +
    '</strong><span class="claimFaces" aria-hidden="true">' +
    faces +
    "</span></button>"
  );
}
