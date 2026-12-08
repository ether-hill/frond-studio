import type { PartId } from "./choir";

export type Head = {
  id: PartId;
  name: string;
  part: string;
  /** What the head is the god of, for the caption. */
  domain: string;
  img: string;
  /** Image aspect (width / height). */
  aspect: number;
  /** Mouth centre and width, as fractions of the image (where syllables float from). */
  mouth: { x: number; y: number; w: number };
  disc: string;
  ink: string;
  /** Vertical offset in the collage, as a fraction of the disc size. */
  drop: number;
  key: string;
};

// Left to right as they sit on the façade of Keizersgracht 123.
export const HEADS: Head[] = [
  {
    id: "apollo",
    name: "Apollo",
    part: "Angelic choir",
    domain: "music and the sun",
    img: "/heads-in-harmony/apollo.webp",
    aspect: 431 / 760,
    mouth: { x: 0.56, y: 0.518, w: 0.14 },
    disc: "#c9a24f",
    ink: "#7a5a1c",
    drop: -0.1,
    key: "1",
  },
  {
    id: "ceres",
    name: "Ceres",
    part: "Harmony",
    domain: "the harvest",
    img: "/heads-in-harmony/ceres.webp",
    aspect: 447 / 760,
    mouth: { x: 0.5, y: 0.6, w: 0.13 },
    disc: "#c8694a",
    ink: "#8a3a22",
    drop: 0.16,
    key: "2",
  },
  {
    id: "mercury",
    name: "Mercury",
    part: "World percussion",
    domain: "messengers and travellers",
    img: "/heads-in-harmony/mercury.webp",
    aspect: 432 / 760,
    mouth: { x: 0.1, y: 0.605, w: 0.12 },
    disc: "#22325a",
    ink: "#22325a",
    drop: -0.02,
    key: "3",
  },
  {
    id: "minerva",
    name: "Minerva",
    part: "Ancient chant",
    domain: "wisdom",
    // In profile, as she sits on the façade (porcelain photo from the webcam piece's refs).
    img: "/heads-in-harmony/minerva-side.webp",
    aspect: 461 / 760,
    mouth: { x: 0.495, y: 0.607, w: 0.15 },
    disc: "#a9bfdc",
    ink: "#3f5d86",
    drop: -0.02,
    key: "4",
  },
  {
    id: "bacchus",
    name: "Bacchus",
    part: "Opera tenor",
    domain: "wine and feasting",
    img: "/heads-in-harmony/bacchus.webp",
    aspect: 437 / 760,
    mouth: { x: 0.435, y: 0.618, w: 0.13 },
    disc: "#ebc4c2",
    ink: "#9b3b45",
    drop: 0.16,
    key: "5",
  },
  {
    id: "diana",
    name: "Diana",
    part: "The blessing",
    domain: "the moon and the hunt",
    img: "/heads-in-harmony/diana.webp",
    aspect: 423 / 760,
    mouth: { x: 0.49, y: 0.56, w: 0.13 },
    disc: "#8fa596",
    ink: "#3e5a48",
    drop: -0.1,
    key: "6",
  },
];
