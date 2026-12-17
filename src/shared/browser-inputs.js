// Mainly only for Safari browser enrolment input field

import { formatMonthYear, MONTH_NAMES } from "./summary-rendering.js";

const storedMonth = /^\d{4}-(0[1-9]|1[0-2])$/;

// Only browsers without input[type=month] need this enhancement.
export function configureMonthInputs(survey, Datepicker) {
  const editor = survey.getQuestionByName("personal_info")?.getItemByName("enrollment")?.editor;
  if (editor?.inputType !== "month") return;
  editor.inputType = "text";
  editor.placeholder = "Month YYYY";

  // SurveyJS displays inputValue but validates and stores value as YYYY-MM.
  Object.defineProperty(editor, "inputValue", {
    get: () => storedMonth.test(editor.value) ? formatMonthYear(editor.value) : editor.value,
    set: text => { editor.value = enrollmentValue(text); },
  });

  survey.onAfterRenderQuestionInput.add((_, { question, htmlElement }) => {
    if (question !== editor || editor.isReadOnly) return;
    enableMonthCompletion(htmlElement);
    attachCalendar(htmlElement, editor, Datepicker);
  });
}

// Preserve incomplete answers for validation instead of guessing a date.
function enrollmentValue(text) {
  const value = (text ?? "").trim();
  const match = value.match(/^([a-z]+)\s+(\d{4})$/i);
  if (!match) return value || undefined;
  const [, name, year] = match;
  const month = MONTH_NAMES.findIndex(item => item.toLowerCase() === name.toLowerCase()) + 1;
  return month ? `${year}-${String(month).padStart(2, "0")}` : value;
}

function enableMonthCompletion(input) {
  // SurveyJS skips repainting when an edit leaves the stored month unchanged.
  input.addEventListener("change", () => {
    const value = enrollmentValue(input.value);
    if (storedMonth.test(value)) input.value = formatMonthYear(value);
  });
  input.addEventListener("input", event => {
    const prefix = input.value.toLowerCase();
    if (event.isComposing || event.inputType !== "insertText") return;
    if (!prefix || input.selectionStart !== prefix.length) return;
    const month = MONTH_NAMES.find(name => name.toLowerCase().startsWith(prefix));
    if (month) {
      input.value = month;
      input.setSelectionRange(prefix.length, month.length);
    }
  });
  // Accept the suggested suffix when typing a space or the first year digit.
  input.addEventListener("beforeinput", event => {
    if (event.isComposing || event.inputType !== "insertText") return;
    if (!/^[ 0-9]$/.test(event.data) || !MONTH_NAMES.includes(input.value)) return;
    if (input.selectionStart === 0 || input.selectionEnd !== input.value.length) return;
    event.preventDefault();
    input.value += " " + event.data.trim();
  });
}

function attachCalendar(input, editor, Datepicker) {
  const button = document.createElement("input");
  button.type = "button";
  button.className = "month-calendar";
  button.setAttribute("aria-label", "Choose enrollment month");
  button.setAttribute("aria-expanded", "false");
  input.parentElement.classList.add("month-year");
  input.after(button);

  button.onmousedown = event => event.preventDefault();
  button.onkeydown = event => {
    if (event.key === "Enter" && button.datepicker) event.preventDefault();
  };
  button.addEventListener("changeDate", () => { editor.value = button.value || undefined; });
  button.onclick = () => {
    if (button.datepicker) return button.datepicker.hide();
    input.blur();
    // Bind only a complete month to the picker. Its parser guesses missing parts.
    button.value = storedMonth.test(editor.value) ? editor.value : "";
    const picker = new Datepicker(button, {
      container: document.body, pickLevel: 1, startView: 1, maxView: 2,
      minDate: new Date(2010, 0), maxDate: new Date(2035, 11),
      format: "yyyy-mm", autohide: true, showOnFocus: false,
      orientation: button.getBoundingClientRect().top > innerHeight / 2 ? "top" : "bottom",
      todayButton: true, todayButtonMode: 1, clearButton: true,
    });
    picker.pickerElement.querySelector(".today-btn").textContent = "This month";
    picker.pickerElement.querySelector(".clear-btn").onclick = () => editor.clearValue();
    button.setAttribute("aria-expanded", "true");
    button.addEventListener("hide", () => {
      button.setAttribute("aria-expanded", "false");
      picker.destroy();
    }, { once: true });
    picker.show();
  };
}
