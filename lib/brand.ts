export const gardenColors = {
  background: "#FFF9F2",
  paper: "#FCFAF5",
  primary: "#35483C",
  secondary: "#A8BBA3",
  accent: "#79866E",
  action: "#52674E",
  blush: "#F4D6D6",
  body: "#65695E",
  border: "#D8D9CC",
};

export const pastels = {
  "Blush Pink": "#F8CECF",
  "Soft Peach": "#F7D9BF",
  "Butter Yellow": "#FDEDA2",
  Lavender: "#DBCEE8",
  "Sky Blue": "#BCDFF6",
  "Mint Cream": "#CEDDBE",
};

export const gardenTheme = {
  name: "Pastel Garden Romance",
  tagline: "A day for love. A lifetime together.",
  ceremonyTime: "9:00 AM",
  ceremonyLocation: "Luntiang Oasis Function Hall",
  receptionTime: "11:00 AM",
  receptionLocation: "Luntiang Oasis Farm and Resort",
  colors: gardenColors,
};

export const wedding = {
  id: "283f58d1-f6e1-4b9d-b367-1f3c48368ac3",
  name: "Deo & Romalyn",
  event_code: "deo-romalyn-2026",
  event_date: "2026-12-23",
  cover_image: "/images/garden-bench.jpg",
  theme: { ...gardenTheme, coupleNames: "Deo & Romalyn" },
};

export function formatDate(date: string) {
  return new Date(date).toLocaleDateString("en-US", {
    month: "long", day: "numeric", year: "numeric", timeZone: "UTC",
  });
}
