// Gives link-preview capture and first paint a populated table while Auth connects.
import { tile } from "./tiles-ui.js";
const players = [
  ["opposite", "Uncle Huat", "West", "bot-uncle"],
  ["before", "Jia Jia", "North", "bot-jas"],
  ["after", "Auntie May", "South", "bot-auntie"],
];
export function initialTable(html) {
  for (const [id, name, wind, portrait] of players) {
    const badge =
      '<div class="seatinfo"><img class="avatar" src="/' +
      portrait +
      '.webp" alt=""><div class="nameplate"><strong>' +
      name +
      "</strong><em>" +
      wind +
      " · Bot</em></div></div>";
    html = html.replace(
      'id="' + id + '"></div>',
      'id="' +
        id +
        '">' +
        badge +
        '<div class="backs" aria-hidden="true">' +
        "<i></i>".repeat(13) +
        "</div></div>",
    );
  }
  const demo = [0, 1, 2, 9, 10, 11, 18, 19, 21, 24, 27, 31, 32, 33];
  return html
    .replace(
      'aria-label="Your tiles"></div>',
      'aria-label="Your tiles">' +
        demo
          .map((t, index) => tile(t, { button: true, index, disabled: true }))
          .join("") +
        "</div>",
    )
    .replace(">Table open<", ">Connecting…<");
}
