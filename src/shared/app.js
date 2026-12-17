// Mounts SurveyJS forms and coordinates calculation, validation, and reporting.
import { Model } from "survey-core";
import { DefaultLight } from "survey-core/themes";
import "survey-core/survey-core.fontless.min.css";
import "survey-js-ui";
import Datepicker from "vanillajs-datepicker/Datepicker";
import "vanillajs-datepicker/css/datepicker.css";

import "../styles.scss";
import { configureMonthInputs } from "./browser-inputs.js";
import { enableUnicodePropertyPatterns, syncCourseCreditDisplays } from "./survey-rules.js";
import { configureExternalCourseSurvey } from "./external-course-survey.js";
import { escapeHtml } from "./summary-rendering.js";
import { renderReportHtml } from "./reporting/render-html.js";

const SUMMARY_QUESTION_NAME = "program_summary_html";
const REPORTING_PAGE_NAME = "reporting";

const surveyTheme = {
  ...DefaultLight,
  cssVariables: {
    ...DefaultLight.cssVariables,
    "--sjs-primary-backcolor": "#18b394",
    "--sjs-primary-backcolor-dark": "#119a7f",
    "--sjs-primary-backcolor-light": "rgba(24, 179, 148, 0.12)",
    "--sjs-font-family": "Noto Sans, Open Sans, Segoe UI, Arial, sans-serif",
  },
};

const defaultLabels = {
  pageTitle: "Program of Examinations",
  kicker: "TU/e",
  heading: "Program of Examinations",
  year: "",
  ariaLabel: "Program form",
  reportingPageTitle: "Review and download",
};

export function mountProgramForm(config) {
  const labels = { ...defaultLabels, ...(config.labels ?? {}) };
  const surveyJson = prepareSurveyDefinition(config.surveySource, labels);
  const choiceLookup = config.createChoiceLookup(surveyJson);
  const survey = new Model(surveyJson);
  const monthInput = document.createElement("input");
  monthInput.type = "month";
  if (monthInput.type !== "month") configureMonthInputs(survey, Datepicker);
  if (labels.year === "2026-2027") {
    survey.onTextMarkdown.add((sender, options) => {
      if (options.element !== sender || options.name !== "description") return;
      options.html = `${escapeHtml(options.text)}<span class="submission-note">
        <strong>Important:</strong> After completing this form, download and carefully review the PDF report.
        <strong>Do not manually edit or modify the PDF.</strong>
        Follow the instructions in the Education Guide to submit the report to the Examination Committee.
      </span>`;
    });
  }
  const summaryQuestion = survey.getQuestionByName(SUMMARY_QUESTION_NAME);
  // The rendered report already escapes answers. Keep SurveyJS from substituting them again.
  summaryQuestion.ignoreHtmlProgressing = true;
  survey.onAfterRenderQuestionInput.add((_, { question, htmlElement }) => {
    // WebKit blocks beforeinput when mask placeholders fill the native maxlength.
    // Pattern masks already enforce their length; let their input handler run.
    if (question.maskType === "pattern") htmlElement.removeAttribute("maxlength");
  });
  survey.onUpdateQuestionCssClasses.add((_, { question, cssClasses }) => {
    const hideCounter = (question.getType() === "text" && question.name !== "id")
      || question.name === "external_course_links";
    if (hideCounter) {
      cssClasses.remainingCharacterCounter = "hide-character-counter";
      cssClasses.constrolWithCharacterCounter = "";
      cssClasses.characterCounterBig = "";
    }
  });
  enableUnicodePropertyPatterns(survey);
  config.configureSurvey?.(survey, choiceLookup);
  const syncExternalCourses = configureExternalCourseSurvey(survey, (message) => window.confirm(message));

  survey.applyTheme(surveyTheme);
  applyPageLabels(labels);
  setBrandAssets(config.logoUrl, config.logoType);

  survey.showQuestionNumbers = "off";
  survey.showCompleteButton = false;
  survey.showCompletePage = false;
  survey.checkErrorsMode = surveyJson.checkErrorsMode ?? "onValueChanged";
  survey.focusFirstQuestionAutomatic = false;
  survey.widthMode = "responsive";

  let isSyncing = false;
  let isDownloading = false;

  const syncSurveyState = () => {
    if (isSyncing) return;

    isSyncing = true;
    try {
      config.beforeCalculate?.(survey, choiceLookup);
      let report = config.calculateReport(survey.data, choiceLookup);
      if (syncExternalCourses?.(report.externalCourses)) {
        report = config.calculateReport(survey.data, choiceLookup);
        syncExternalCourses(report.externalCourses);
      }
      config.afterCalculate?.(survey, report);
      if (labels.versionNotice) {
        report.validations.unshift({
          label: "Form version",
          status: "warning",
          detail: labels.versionNotice,
        });
        report.hasWarnings = true;
        report.isComplete = false;
      }
      syncCourseCreditDisplays(survey, report, choiceLookup);
      const reportContent = config.buildReportContent(report, survey.data, choiceLookup, labels);

      for (const [questionName, renderHtml] of Object.entries(
        config.htmlQuestionRenderers ?? {},
      )) {
        const question = survey.getQuestionByName(questionName);
        if (question) {
          question.html = renderHtml(report, survey.data, choiceLookup, labels);
        }
      }

      const ectsPanel = document.getElementById("ectsPanel");
      if (ectsPanel) {
        ectsPanel.innerHTML = config.renderEctsPanel(report, labels);
      }

      summaryQuestion.html = renderReportHtml(reportContent);

      document.body.classList.toggle(
        "is-summary-page",
        survey.currentPage?.name === REPORTING_PAGE_NAME,
      );
      const isFirstPage = survey.currentPageNo === 0;
      if (survey.showTitle !== isFirstPage) {
        survey.showTitle = isFirstPage;
      }
      document.body.classList.toggle("is-first-survey-page", isFirstPage);
      syncReportNavigationButton(survey);
      return reportContent;
    } finally {
      isSyncing = false;
    }
  };

  survey.onValidateQuestion.add((sender, options) => {
    config.validateQuestion?.(sender, options);
  });

  survey.onValueChanged.add(syncSurveyState);
  survey.onCurrentPageChanged.add(() => {
    queueMicrotask(syncSurveyState);
  });
  survey.onCompleting.add((sender, options) => {
    options.allow = false;
    const reportingPage = sender.getPageByName(REPORTING_PAGE_NAME);
    if (reportingPage) {
      sender.currentPage = reportingPage;
    }
    syncSurveyState();
  });

  // SurveyJS stops clicks inside its navigation before they bubble to the document.
  document.addEventListener("click", async (event) => {
    const button = event.target.closest("[data-download-report]");
    if (!button) return;

    event.preventDefault();
    event.stopPropagation();
    if (isDownloading) return;
    isDownloading = true;
    button.disabled = true;
    try {
      const content = syncSurveyState();
      const { downloadReportPdf } = await import("./reporting/download-pdf.js");
      await downloadReportPdf(content, {
        logoUrl: config.logoUrl,
        filename: `${config.slug}-program-of-examinations-${content.academicYear}.pdf`,
      });
    } catch (error) {
      console.error("PDF generation failed.", error);
      const status = document.querySelector("[data-report-download-status]");
      if (status) {
        status.textContent = "The PDF could not be generated. Please try downloading it again.";
        status.hidden = false;
      }
    } finally {
      isDownloading = false;
      button.disabled = false;
    }
  }, { capture: true });

  window.addEventListener("beforeprint", syncSurveyState);

  syncSurveyState();
  renderSurvey(survey, document.getElementById("surveyElement"));
  syncSurveyState();

  return survey;
}

function syncReportNavigationButton(survey) {
  queueMicrotask(() => {
    const surveyElement = document.getElementById("surveyElement");
    const existingButton = surveyElement?.querySelector("[data-report-navigation]");
    const previousButton = surveyElement?.querySelector(".sd-navigation__prev-btn");
    const isReportingPage = survey.currentPage?.name === REPORTING_PAGE_NAME;

    if (!isReportingPage || !previousButton) {
      existingButton?.remove();
      return;
    }

    const button = existingButton ?? document.createElement("button");
    button.type = "button";
    button.className = "sd-btn sd-btn--action print-button summary-navigation-print-button";
    button.dataset.reportNavigation = "";
    button.dataset.downloadReport = "";
    button.textContent = "Download PDF";
    previousButton.insertAdjacentElement("afterend", button);
  });
}

function prepareSurveyDefinition(source, labels) {
  const surveyDefinition = cloneJson(source);
  surveyDefinition.showCompletePage = false;
  surveyDefinition.completedHtml = "";

  let reportingPage = surveyDefinition.pages.find(
    (page) => page.name === REPORTING_PAGE_NAME,
  );

  if (!reportingPage) {
    reportingPage = { name: REPORTING_PAGE_NAME };
    surveyDefinition.pages.push(reportingPage);
  }

  reportingPage.title = labels.reportingPageTitle === "Review and print" ? "Review and download" : labels.reportingPageTitle;
  reportingPage.elements = [
    {
      type: "html",
      name: SUMMARY_QUESTION_NAME,
      html: '<article class="summary-report"><p>Preparing summary...</p></article>',
    },
  ];

  return surveyDefinition;
}

function cloneJson(value) {
  if (typeof structuredClone === "function") {
    return structuredClone(value);
  }

  return JSON.parse(JSON.stringify(value));
}

function renderSurvey(model, container) {
  if (!container) {
    throw new Error("Survey container was not found.");
  }

  if (typeof model.render !== "function") {
    throw new Error(
      "SurveyJS render method is unavailable. Check that survey-js-ui is installed.",
    );
  }

  model.render(container);
}

function applyPageLabels(labels) {
  document.title = labels.pageTitle;
  setText("appKicker", labels.kicker);
  setText("appTitle", labels.heading);
  setText("appYear", labels.year);

  const surveyShell = document.querySelector(".survey-shell");
  if (surveyShell) {
    surveyShell.setAttribute("aria-label", labels.ariaLabel);
  }
}

function setText(id, value) {
  const element = document.getElementById(id);
  if (!element) return;
  element.textContent = value;
  element.hidden = value === "";
}

function setBrandAssets(logoUrl, logoType = "image/jpeg") {
  const logo = document.getElementById("tueLogo");
  if (logo) {
    logo.hidden = !logoUrl;
    if (logoUrl) {
      logo.src = logoUrl;
      logo.addEventListener(
        "error",
        () => {
          logo.hidden = true;
        },
        { once: true },
      );
    }
  }

  if (!logoUrl) return;

  let favicon = document.querySelector("link[rel='icon']");
  if (!favicon) {
    favicon = document.createElement("link");
    favicon.rel = "icon";
    document.head.append(favicon);
  }

  favicon.type = logoType;
  favicon.href = logoUrl;
}
