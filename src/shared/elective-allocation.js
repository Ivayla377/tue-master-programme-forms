import { roundCredits } from "./course-selection.js";

/**
 * Allocates whole courses to a credit requirement in selection order.
 *
 * Use for programmes that allocate whole courses between sections.
 */
export function allocateCoursesToTarget(courses, targetCredits) {
  const required = [];
  const excess = [];
  let allocatedCredits = 0;

  for (const course of courses) {
    const credits = Number(course?.credits) || 0;
    if (allocatedCredits + credits <= targetCredits) {
      required.push(course);
      allocatedCredits += credits;
    } else {
      excess.push(course);
    }
  }

  return {
    required,
    excess,
    requiredCredits: allocatedCredits,
    excessCredits: sumCourseCredits(excess),
  };
}

function sumCourseCredits(courses) {
  return courses.reduce(
    (total, course) => total + (Number(course?.credits) || 0),
    0,
  );
}

// Use when a course can contribute to both a requirement and the elective space.
export function allocateCreditsToTarget(selectedCredits, targetCredits) {
  const requiredCredits = Math.min(selectedCredits, targetCredits);
  return {
    requiredCredits,
    excessCredits: roundCredits(selectedCredits - requiredCredits),
  };
}
