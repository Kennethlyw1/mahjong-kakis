export const pack = {
  uncle: {
    dots: "Wah, so many dots. You paying by instalment ah?",
    bamboo: "Bamboo also throw? My panda got supper already.",
    characters: "This one got character. Your discard also got drama, lah.",
    wind: "Wah, free air-con. Thanks for the wind, boss.",
    dragon: "Dragon also give away. Today you very generous, hor?",
    repeat: "Same tile again? This one got season parking ah?",
  },
  jia: {
    dots: "Wah, bubble tea toppings also you discard, sia.",
    bamboo: "Free bamboo delivery! Panda group chat going wild already.",
    characters: "Wah, big character energy. Straight into the river, sia.",
    wind: "Wind so strong, my fringe gone already, leh.",
    dragon: "Dragon got retrenched before lunch, sia.",
    repeat: "Eh, this tile got unlimited re-entry pass ah?",
  },
  auntie: {
    dots: "Aiyo, all these dots. You counting fishballs ah?",
    bamboo: "Throw bamboo like that, later no chopsticks how?",
    characters: "Wah, write so nicely, still kena thrown out!",
    wind: "Aiyo, wind so big, hold your kopi tight!",
    dragon: "Dragon come visit, you chase it home already!",
    repeat: "This tile again? Auntie see until can recognise the mother!",
  },
};
export function category(tile, kind) {
  return kind === "repeat"
    ? "repeat"
    : tile < 9
      ? "dots"
      : tile < 18
        ? "bamboo"
        : tile < 27
          ? "characters"
          : tile < 31
            ? "wind"
            : "dragon";
}
export function cueKey(r) {
  return [r.speaker, r.tile, r.kind].join("-");
}
export function instantLine(r) {
  const cat = category(r.tile, r.kind);
  return {
    ...r,
    text: pack[r.speaker][cat],
    source: "house",
    audio: "asset",
    file: "/voices/" + r.speaker + "-" + cat + ".mp3",
  };
}
