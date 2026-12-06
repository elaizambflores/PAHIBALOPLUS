// Placeholder campus layout. x, y, w, h are percentages of the map.
// Edit these to match your school (the admin page will manage them later).
export const BUILDINGS = [
  { id: "library", name: "Library",        floors: 3, x: 8,  y: 10, w: 30, h: 25 },
  { id: "gym",     name: "Gymnasium",      floors: 2, x: 58, y: 12, w: 32, h: 30 },
  { id: "admin",   name: "Admin Building", floors: 3, x: 10, y: 58, w: 30, h: 28 },
  { id: "canteen", name: "Canteen",        floors: 1, x: 58, y: 62, w: 28, h: 24 }
];
export const CATEGORIES = ["ID & cards", "Wallet & money", "Phone & gadgets", "Bags", "Keys", "Clothing", "Books & school supplies", "Other"];

// Programs a memo can be intended for. Edit this list to match your school.
export const PROGRAMS = ["All programs", "BSIT", "BSCS", "BSIS", "BSEd", "BEEd", "BSBA", "BSHM", "BSTM", "BSCE", "BSEE", "BSME", "BSIE"];