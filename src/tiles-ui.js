import { tileName } from "../supabase/functions/_shared/tiles.js";
export function tile(
  t,
  {
    button = false,
    selected = false,
    index = 0,
    mini = false,
    drawn = false,
    disabled = false,
  } = {},
) {
  const classes = [
    "tile",
    mini && "mini",
    selected && "selected",
    drawn && "drawn",
  ]
    .filter(Boolean)
    .join(" ");
  const label = tileName(t) + (drawn ? " · Just drawn" : "");
  const art =
    '<img class="faceart" src="/tiles/' + t + '.svg" alt="" draggable="false">';
  if (button)
    return (
      '<button type="button" class="' +
      classes +
      '" data-tile="' +
      t +
      '" data-index="' +
      index +
      '" aria-label="' +
      label +
      '" aria-pressed="' +
      selected +
      '" ' +
      (disabled ? "disabled" : "") +
      ' title="' +
      label +
      '">' +
      art +
      "</button>"
    );
  return (
    '<span class="' +
    classes +
    '" role="img" aria-label="' +
    label +
    '" title="' +
    label +
    '">' +
    art +
    "</span>"
  );
}
