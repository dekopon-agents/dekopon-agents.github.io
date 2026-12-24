import sunny from "./sunny-side-up.json";
import cedar from "./cedar-cove.json";
import shoals from "./sandbox-shoals.json";
import sunset from "./sunset-zest.json";
import tangerine from "./hang-tangerine.json";

/** In the order the tour visits them; finishing each one opens the next. */
export const COURSES = [sunny, cedar, shoals, sunset, tangerine];
export const course = id => COURSES.find(c => c.id === id);
