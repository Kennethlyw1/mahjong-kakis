export const speakers = {
  auntie: {
    name: "Auntie May",
    title: "Auntie Says",
    art: "auntie",
    voice: "coral",
    style:
      "A warm middle-aged Singaporean auntie, mock-scandalised, amused, expressive, affectionate scolding.",
  },
  uncle: {
    name: "Uncle Huat",
    title: "Uncle Says",
    art: "uncle",
    voice: "onyx",
    style:
      "An older Singaporean uncle with a low, dry, deadpan voice and impeccable comic timing.",
  },
  jia: {
    name: "Jia Jia",
    title: "Jia Jia Says",
    art: "jia",
    voice: "shimmer",
    style:
      "A witty young adult Singaporean woman, quick bright delivery, playful competitive energy.",
  },
};
export const speakerFor = (seq) => ["uncle", "jia", "auntie"][(seq - 1) % 3];
