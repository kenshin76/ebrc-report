"use strict";

const byId = (id) => document.getElementById(id);
const report = JSON.parse(byId("report-data").textContent);
const oneDay = 86_400_000;
const atMidnight = (date) => Date.parse(`${date}T00:00:00+09:00`);
const shortDate = (date) => date.slice(5, 10).replace("-", ".");
const fullDate = (date) => date.slice(0, 10).replaceAll("-", ".");
const formatTime = (value) => `${fullDate(value)} ${value.slice(11, 16)}`;
const development = report.schedule.filter((row) => row.track === "development");
const preparation = development.filter((row) => row.phase === "개발 준비");
const implementation = development.filter((row) => row.phase !== "개발 준비");
const infrastructure = report.schedule.filter((row) => row.track === "infrastructure");
const dated = infrastructure.filter((row) => row.start && row.end);
const undated = infrastructure.filter((row) => !row.start || !row.end);
const phaseOrder = ["개발 준비", "1차 개발", "1차 요구사항 적용", "2차 요구사항 적용", "LDAP 인증"];
const recordedPhases = [...new Set(development.map((row) => row.phase))];
const phases = phaseOrder.filter((phase) => recordedPhases.includes(phase));
phases.push(...recordedPhases.filter((phase) => !phaseOrder.includes(phase)));
const launchEntry = report.work.find((row) => row.tags.includes("서비스 오픈"));
const serviceLaunch = launchEntry && {
  id: "service-launch",
  track: "launch",
  label: "서비스 오픈",
  task: launchEntry.task,
  status: "오픈",
  start: launchEntry.date,
};
const itemsById = new Map(report.schedule.map((row) => [row.id, row]));
if (serviceLaunch) itemsById.set(serviceLaunch.id, serviceLaunch);
const timeOffTypes = { recovery: { label: "리커버리데이", short: "리" }, leave: { label: "연차", short: "연" } };
const timeOffByDate = new Map(report.timeOff.map(({ date, kind }) => [date, {
  id: `time-off-${date}`,
  track: kind,
  label: timeOffTypes[kind].label,
  task: "업무 없음",
  start: date,
}]));
for (const item of timeOffByDate.values()) itemsById.set(item.id, item);
const axisEnd = serviceLaunch && serviceLaunch.start > report.axis.end ? serviceLaunch.start : report.axis.end;
const domainStart = atMidnight(report.axis.start);
const dayCount = (atMidnight(axisEnd) - domainStart) / oneDay + 1;
const timeZone = report.axis.timeZone;
const dateFormat = new Intl.DateTimeFormat("sv-SE", { timeZone, year: "numeric", month: "2-digit", day: "2-digit" });
const weekdayFormat = new Intl.DateTimeFormat("ko-KR", { timeZone, weekday: "short" });
const days = Array.from({ length: dayCount }, (_, index) => {
  const timestamp = domainStart + index * oneDay;
  return { date: dateFormat.format(timestamp), weekday: weekdayFormat.format(timestamp) };
});
const countDays = (rows) => new Set(rows.map((row) => row.start)).size;
const statusClasses = { 준비: "preparing", 완료: "completed", 누락: "missing", 생략: "skipped" };

function element(tag, className, content) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (content !== undefined) node.textContent = content;
  return node;
}

function dateElement(date, content = shortDate(date)) {
  const time = element("time", "", content);
  time.dateTime = date;
  return time;
}

function status(label) {
  return element("span", `status ${statusClasses[label] ?? ""}`, label);
}

function renderOverview() {
  const first = report.work[0].date;
  const last = report.work.at(-1).date;
  byId("report-period").textContent = `${fullDate(first)} – ${fullDate(last)}`;
  const milestones = implementation.filter((row) => row.status === "완료").map((row) => ({
    date: row.start,
    title: `${row.phase}${row.phase === "LDAP 인증" ? " 개발" : ""} 완료`,
  }));
  if (serviceLaunch) milestones.push({ date: serviceLaunch.start, title: serviceLaunch.label, launch: true });
  byId("milestones").replaceChildren(...milestones.map((milestone) => {
    const item = element("li", milestone.launch ? "launch" : "");
    const marker = element("i", "milestone-marker");
    marker.setAttribute("aria-hidden", "true");
    item.append(dateElement(milestone.date), marker, element("strong", "", milestone.title));
    return item;
  }));
  const stats = [
    ["프로젝트 업무", report.work.length, "일", "업무일지 기록일"],
    ["개발 일정", countDays(implementation), "일", `개발 준비 ${countDays(preparation)}일 별도`],
    ["인프라 일정", dated.length, "건", "신청·완료 시각 확인"],
    ["누락/생략 업무", undated.length, "건", `누락 ${undated.filter((row) => row.status === "누락").length} · 생략 ${undated.filter((row) => row.status === "생략").length}`],
  ];
  byId("stats").replaceChildren(...stats.map(([label, value, unit, note]) => {
    const item = element("article", "stat");
    const number = element("div", "stat-value");
    number.append(element("strong", "", value), element("small", "", unit));
    item.append(element("span", "", label), number, element("p", "", note));
    return item;
  }));
  byId("axis-caption").textContent = `${shortDate(report.axis.start)}–${shortDate(axisEnd)} · 하루 한 칸 · 한국 표준시(KST)`;
}

function renderExceptions() {
  const heading = element("div", "exception-heading");
  const title = element("h3", "", "누락/생략 업무");
  title.id = "exceptions-title";
  heading.append(title, element("span", "exception-count", `${undated.length}건`));
  const list = element("ul", "exception-list");
  for (const row of undated) {
    const item = element("li", "exception");
    const description = element("div");
    description.append(element("strong", "", row.label));
    if (row.note) description.append(element("p", "", row.note));
    item.append(status(row.status), description);
    list.append(item);
  }
  byId("exceptions").replaceChildren(heading, list);
}

function axisRows() {
  const monthRow = element("div", "timeline-row axis-header");
  const monthCells = element("div", "axis-months");
  const months = new Map();
  for (const { date } of days) {
    const month = date.slice(0, 7);
    months.set(month, (months.get(month) ?? 0) + 1);
  }
  for (const [month, count] of months) {
    const label = element("span", "", `${Number(month.slice(5))}월`);
    label.style.gridColumn = `span ${count}`;
    monthCells.append(label);
  }
  monthRow.append(element("div", "row-label", "일정 항목"), monthCells);
  const dayRow = element("div", "timeline-row");
  const dayCells = element("div", "axis-days");
  for (const { date, weekday } of days) {
    const dayLabel = `${fullDate(date)} (${weekday})`;
    const timeOff = timeOffByDate.get(date);
    const cell = timeOff
      ? element("button", `day-off ${timeOff.track}`, date.slice(8))
      : element("span", ["토", "일"].includes(weekday) ? "weekend" : "", date.slice(8));
    cell.title = timeOff ? `${dayLabel} · ${timeOff.label} · 업무 없음` : dayLabel;
    if (timeOff) {
      cell.type = "button";
      cell.dataset.mark = timeOff.id;
      cell.setAttribute("aria-label", cell.title);
      const indicator = element("small", "", timeOffTypes[timeOff.track].short);
      indicator.setAttribute("aria-hidden", "true");
      cell.append(indicator);
    }
    dayCells.append(cell);
  }
  dayRow.append(element("div", "row-label", "한국 표준시 (KST)"), dayCells);
  return [monthRow, dayRow];
}

function groupRow(label, caption, infra = false) {
  const group = element("div", `timeline-row timeline-group${infra ? " infra" : ""}`);
  group.append(element("div", "row-label", label), element("span", "group-caption", caption));
  return group;
}

function mark(row) {
  const isRange = row.track === "infrastructure";
  const style = isRange ? "range" : `point ${statusClasses[row.status] ?? ""}`;
  const start = isRange ? Date.parse(row.start) : atMidnight(row.start) + oneDay / 2;
  const node = element("button", `mark ${style}`);
  node.type = "button";
  node.dataset.mark = row.id;
  node.dataset.track = row.track;
  node.style.left = `${(start - domainStart) / (dayCount * oneDay) * 100}%`;
  if (isRange) node.style.width = `${(Date.parse(row.end) - start) / (dayCount * oneDay) * 100}%`;
  const period = isRange ? `${formatTime(row.start)}–${formatTime(row.end)}` : fullDate(row.start);
  const title = row.status === "준비" ? row.task : row.label;
  node.title = `${title} · ${period} · ${row.status}`;
  node.setAttribute("aria-label", `${node.title} 세부 기록`);
  const symbol = element("i");
  symbol.setAttribute("aria-hidden", "true");
  node.append(symbol);
  return node;
}

function eventRow(label, rows, index, selectable = false) {
  const row = element("div", `timeline-row event-row${index % 2 ? " tinted" : ""}`);
  row.dataset.track = rows[0].track;
  const name = element(selectable ? "button" : "div", "row-label", label);
  if (selectable) {
    name.type = "button";
    name.dataset.mark = rows[0].id;
    name.setAttribute("aria-label", `${label} 세부 기록`);
  }
  const plot = element("div", "plot");
  plot.append(...rows.map(mark));
  row.append(name, plot);
  return row;
}

function renderDetail(id) {
  const row = itemsById.get(id);
  const isRange = row.track === "infrastructure";
  const summary = element("div", "event-summary");
  const symbol = element("span", "event-symbol");
  symbol.setAttribute("aria-hidden", "true");
  const copy = element("div", "event-copy");
  copy.append(element("h3", "", row.label));
  if (row.task !== row.label) copy.append(element("p", "", row.task));
  if (row.note) copy.append(element("p", "event-note", row.note));
  summary.append(symbol, copy);

  const fields = isRange
    ? [["신청", dateElement(row.start, formatTime(row.start))], ["완료", dateElement(row.end, formatTime(row.end))],
      ["방식", row.requestMethod]]
    : [["기록일", dateElement(row.start, fullDate(row.start))]];
  const meta = element("dl", "event-meta");
  if (isRange) {
    meta.tabIndex = 0;
    meta.setAttribute("aria-label", "신청·완료 시각과 방식");
  }
  for (const [name, value] of fields) {
    if (!value) continue;
    const item = element("div");
    const definition = element("dd");
    definition.append(value);
    item.append(element("dt", "", name), definition);
    meta.append(item);
  }
  const detail = byId("event-detail");
  detail.dataset.track = row.track;
  detail.replaceChildren(summary, meta);
  for (const button of byId("timeline-grid").querySelectorAll("button[data-mark]")) {
    button.setAttribute("aria-pressed", String(button.dataset.mark === id));
  }
}

let timelineView = "all";
let selectedEvent = development[0].id;

function renderTimeline() {
  const grid = byId("timeline-grid");
  grid.style.setProperty("--days", dayCount);
  grid.style.setProperty("--day-size", `${100 / dayCount}%`);
  grid.style.setProperty("--week-size", `${700 / dayCount}%`);
  grid.style.setProperty("--plot-width", `${dayCount * 19.6}px`);
  const firstWeekday = "월화수목금토일".indexOf(days[0].weekday);
  // CSS offsets a repeated background relative to the space left by its width.
  grid.style.setProperty("--week-offset", `${-100 * firstWeekday / (dayCount - 7)}%`);
  const timeOffStops = days.flatMap(({ date }, index) => {
    const timeOff = timeOffByDate.get(date);
    if (!timeOff) return [];
    const start = `${100 * index / dayCount}%`;
    const end = `${100 * (index + 1) / dayCount}%`;
    const color = `var(--${timeOff.track}-wash)`;
    return [`transparent ${start}`, `${color} ${start}`, `${color} ${end}`, `transparent ${end}`];
  });
  if (timeOffStops.length) {
    grid.style.setProperty("--time-off-bands", `linear-gradient(to right, ${timeOffStops.join(", ")})`);
  }
  const rows = axisRows();
  if (timelineView !== "infrastructure") {
    rows.push(groupRow("개발 일정", `개발 준비 ${countDays(preparation)}일 · 개발 ${countDays(implementation)}일`));
    rows.push(...phases.map((phase, index) => eventRow(phase, development.filter((row) => row.phase === phase), index)));
  }
  if (timelineView !== "development") {
    rows.push(groupRow("인프라 일정", `신청·완료 ${dated.length}건`, true));
    rows.push(...dated.map((row, index) => eventRow(row.label, [row], index, true)));
  }
  if (serviceLaunch && timelineView !== "infrastructure") {
    rows.push(eventRow(serviceLaunch.label, [serviceLaunch], 0, true));
  }
  grid.replaceChildren(...rows);
  if (!grid.querySelector(`[data-mark="${selectedEvent}"]`)) {
    selectedEvent = (timelineView === "infrastructure" ? dated[0] : development[0]).id;
  }
  byId("exceptions").hidden = timelineView === "development";
  renderDetail(selectedEvent);
}

function showSelected(button) {
  const scroller = byId("timeline-scroll");
  const stickyWidth = byId("timeline-grid").querySelector(".row-label").offsetWidth;
  const view = scroller.getBoundingClientRect();
  const target = button.getBoundingClientRect();
  const outside = target.left < view.left + stickyWidth || target.right > view.right;
  if (outside) {
    const delta = (target.left + target.right - view.left - stickyWidth - view.right) / 2;
    scroller.scrollBy({ left: delta, behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "instant" : "smooth" });
  }
}

byId("timeline-filter").addEventListener("click", (event) => {
  const button = event.target.closest("button[data-view]");
  if (!button) return;
  timelineView = button.dataset.view;
  for (const candidate of byId("timeline-filter").querySelectorAll("button")) {
    candidate.setAttribute("aria-pressed", String(candidate === button));
  }
  renderTimeline();
});

byId("timeline-grid").addEventListener("click", (event) => {
  const button = event.target.closest("button[data-mark]");
  if (!button) return;
  selectedEvent = button.dataset.mark;
  renderDetail(selectedEvent);
  if (button.classList.contains("row-label")) {
    showSelected(byId("timeline-grid").querySelector(`.mark[data-mark="${selectedEvent}"]`));
  }
});

const workTags = { "개발 일정": "dev", "인프라 일정": "infra", "서비스 오픈": "launch-tag" };
const pageSize = 8;
let selectedMonth = "all";
let visibleLimit = pageSize;

function workEntry(row) {
  const entry = element("li", "log-entry");
  const tags = element("div", "tags");
  for (const label of row.tags) tags.append(element("span", `tag ${workTags[label] ?? ""}`, label));
  const source = element("a", "source-ref", row.sourceRef);
  source.href = row.url;
  source.target = "_blank";
  source.rel = "noopener";
  source.title = "업무일지 원문 셀 열기";
  entry.append(dateElement(row.date), tags, element("p", "", row.task), source);
  return entry;
}

function renderWorklog() {
  const query = byId("log-search").value.trim().toLocaleLowerCase("ko-KR");
  const results = report.work.filter((row) => {
    const matchesMonth = selectedMonth === "all" || row.date.slice(5, 7) === selectedMonth;
    const searchText = [row.date, shortDate(row.date), row.task, ...row.tags].join(" ").toLocaleLowerCase("ko-KR");
    return matchesMonth && searchText.includes(query);
  });
  const visible = results.slice(0, visibleLimit);
  byId("log-entries").replaceChildren(...visible.map(workEntry));
  if (!results.length) byId("log-entries").append(element("li", "empty-result", "검색 조건에 맞는 업무 내역이 없습니다."));
  byId("log-count").textContent = `${results.length}일 중 ${visible.length}일 표시`;
  byId("log-more").hidden = visibleLimit >= results.length;
}

byId("month-filter").addEventListener("click", (event) => {
  const button = event.target.closest("button[data-month]");
  if (!button) return;
  selectedMonth = button.dataset.month;
  visibleLimit = pageSize;
  for (const candidate of byId("month-filter").querySelectorAll("button")) {
    candidate.setAttribute("aria-pressed", String(candidate === button));
  }
  renderWorklog();
});

byId("log-search").addEventListener("input", () => {
  visibleLimit = pageSize;
  renderWorklog();
});

byId("log-more").addEventListener("click", () => {
  visibleLimit += pageSize;
  renderWorklog();
});

renderOverview();
renderExceptions();
renderTimeline();
byId("timeline-scroll").scrollLeft = 0;
renderWorklog();
