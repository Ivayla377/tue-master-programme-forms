// Connects external-course validation and course choices to the SurveyJS dynamic panel.
import {
  COURSE_REFERENCE,
  EXTERNAL_COURSES_QUESTION,
  EXTERNAL_DECLARATIONS,
  SUPPORTING_FIELDS,
  externalCourseReferenceLabel,
  hasExternalCourseDetails,
} from "./external-courses.js";

export function configureExternalCourseSurvey(survey, confirmCourseChange) {
  const question = survey.getQuestionByName(EXTERNAL_DECLARATIONS);
  if (!question) return undefined;

  const generalQuestion = survey.getQuestionByName(EXTERNAL_COURSES_QUESTION);
  const choiceSignatures = new WeakMap();
  const emptyTitle = question.templateTitle;
  let state;
  let updatingRows = false;

  survey.onUpdateQuestionCssClasses.add((_, { question: styledQuestion, cssClasses }) => {
    if (styledQuestion === question) cssClasses.root += " external-course-declarations";
  });

  survey.onDynamicPanelValueChanging.add((_, options) => {
    if (updatingRows || options.question !== question || options.name !== COURSE_REFERENCE) return;
    const { oldValue, value, panel, panelData } = options;
    if (oldValue === value) return;
    if (state?.options.get(oldValue)?.institution
      || (value && (!state?.options.has(value) || question.panels.some((other) =>
        other !== panel && other.getQuestionByName(COURSE_REFERENCE).value === value)))) {
      options.value = oldValue;
      return;
    }
    if (oldValue && hasExternalCourseDetails(panelData)) {
      if (!confirmCourseChange("Change the selected course and clear its supporting answers?")) {
        options.value = oldValue;
        return;
      }
      for (const field of SUPPORTING_FIELDS) panel.getQuestionByName(field).clearValue();
    }
  });

  survey.onDynamicPanelRemoving.add((_, options) => {
    if (options.question !== question) return;
    const ref = options.panel.getQuestionByName(COURSE_REFERENCE).value;
    if (state?.options.get(ref)?.institution) options.allow = false;
  });

  survey.onValidateQuestion.add((_, options) => {
    if (!state?.active) return;
    if (options.question === generalQuestion) options.error = state.answerError;
    else if (options.question === question) options.error = state.panelError;
    else {
      const index = question.panels.indexOf(options.question.parent);
      if (index >= 0) options.error = state.rowErrors[index]?.[options.name] ?? "";
    }
  });

  survey.onValidatePage.add((_, { page }) => {
    if (page !== question.page || !state?.active) return;
    question.panels.forEach((panel, index) => {
      if (Object.keys(state.rowErrors[index] ?? {}).length
        || panel.questions.some((field) => field.isRequired && field.isEmpty())) {
        panel.expand();
      }
    });
  });

  return (nextState) => {
    const becameActive = nextState.active && !state?.active;
    const previousRequired = state?.required ?? [];
    state = nextState;
    survey.setVariable("required_external_course_count", state.required.length);
    const rows = question.panels.map((panel) => panel.getValue() ?? {});
    const addedRequiredPanels = new Set();
    let updated = false;

    // Drop obsolete automatic prefills without discarding student-written answers.
    for (let index = rows.length - 1; index >= 0; index--) {
      const row = rows[index];
      const prefilled = previousRequired.find(({ ref }) => ref === row[COURSE_REFERENCE]);
      if (prefilled && !state.options.has(prefilled.ref)
        && row.institution === prefilled.institution
        && !hasExternalCourseDetails({ ...row, institution: undefined })) {
        rows.splice(index, 1);
        updated = true;
      }
    }
    if (state.active && (becameActive || updated) && !rows.length) {
      rows.push({});
      updated = true;
    }
    for (const course of state.required) {
      let index = rows.findIndex((row) => row[COURSE_REFERENCE] === course.ref);
      if (index < 0) index = rows.findIndex((row) => !row[COURSE_REFERENCE] && !hasExternalCourseDetails(row));
      if (index < 0) index = rows.length;
      const row = rows[index] ?? {};
      if (row[COURSE_REFERENCE] !== course.ref) addedRequiredPanels.add(index);
      if (row[COURSE_REFERENCE] !== course.ref || row.institution !== course.institution) {
        rows[index] = { ...row, [COURSE_REFERENCE]: course.ref, institution: course.institution };
        updated = true;
      }
    }
    if (updated) {
      updatingRows = true;
      try {
        question.value = rows;
      } finally {
        updatingRows = false;
      }
    }

    const selected = new Set(rows.map((row) => row[COURSE_REFERENCE]).filter(Boolean));
    question.panels.forEach((panel, index) => {
      const dropdown = panel.getQuestionByName(COURSE_REFERENCE);
      dropdown.keepIncorrectValues = true;
      const ref = rows[index]?.[COURSE_REFERENCE];
      const course = state.options.get(ref);
      const locked = Boolean(course?.institution);
      dropdown.readOnly = locked;
      panel.getQuestionByName("institution").readOnly = locked;
      const choices = [...state.options.values()]
        .filter((option) => option.ref === ref || (!selected.has(option.ref) && !option.institution))
        .map((option) => ({ value: option.ref, text: option.label }));
      if (ref && !course) {
        choices.unshift({
          value: ref, text: `${externalCourseReferenceLabel(ref)} (no longer selected)`, enableIf: "false",
        });
      }
      const signature = JSON.stringify(choices);
      if (choiceSignatures.get(dropdown) !== signature) {
        dropdown.choices = choices;
        choiceSignatures.set(dropdown, signature);
      }
      const title = ref ? `${emptyTitle}: {panel.course_ref}` : emptyTitle;
      if (panel.title !== title) panel.title = title;
      if (addedRequiredPanels.has(index)) panel.expand();
    });
    return updated;
  };
}
