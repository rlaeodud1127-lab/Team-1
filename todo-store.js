// 할 일 데이터: 첫 화면과 체크리스트가 함께 씁니다.
// 할 일은 이 브라우저의 localStorage에만 저장됩니다.
const STORAGE_KEY = "study-helper-todos";
const LOG_KEY = "study-helper-done-log"; // 날짜별로 끝낸 개수

const PRIORITIES = { 0: "보통", 1: "낮음", 2: "중간", 3: "높음" };
const PRIORITY_ORDER = [3, 2, 0, 1];
const REPEATS = { "": "안 함", daily: "매일", weekdays: "평일마다", weekly: "매주" };
const WEEKDAYS = "일월화수목금토";

let todos = readTodos();
let doneLog = readJson(LOG_KEY, {});

// ---------- 날짜 ----------

function toKey(date) {
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return date.getFullYear() + "-" + month + "-" + day;
}

function toDate(key) {
  const parts = key.split("-").map(Number);
  return new Date(parts[0], parts[1] - 1, parts[2]);
}

function addDays(key, days) {
  const date = toDate(key);
  date.setDate(date.getDate() + days);
  return toKey(date);
}

function today() { return toKey(new Date()); }

function daysUntil(key) { return Math.round((toDate(key) - toDate(today())) / 86400000); }

function shortDate(key) {
  const date = toDate(key);
  return (date.getMonth() + 1) + "/" + date.getDate() + " " + WEEKDAYS[date.getDay()];
}

// 마감일을 [큰 글씨, 작은 글씨]로 나타냅니다.
function dueText(key) {
  const days = daysUntil(key);
  if (days < 0) return [-days + "일 지남", shortDate(key)];
  if (days === 0) return ["오늘", shortDate(key)];
  if (days === 1) return ["내일", shortDate(key)];
  return ["D-" + days, shortDate(key)];
}

// ---------- 저장 ----------

function readJson(key, fallback) {
  try {
    return JSON.parse(localStorage.getItem(key)) || fallback;
  } catch (error) {
    return fallback; // 저장된 값을 읽을 수 없으면 기본값으로 시작
  }
}

function newId() { return Date.now().toString(36) + Math.random().toString(36).slice(2, 8); }

function hasDoneStep(todo) {
  return (todo.steps || []).some(function (step) { return step.done; });
}

function readTodos() {
  const saved = readJson(STORAGE_KEY, []);
  if (!Array.isArray(saved)) return [];
  // 이전 버전에서 저장한 할 일에는 없는 값을 채웁니다.
  return saved.map(function (todo) {
    return Object.assign(
      { id: newId(), text: "", done: false, doneAt: "", due: "", priority: 0, subject: "", repeat: "", note: "", steps: [], nextId: "", started: hasDoneStep(todo) },
      todo
    );
  });
}

function save() {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(todos));
  localStorage.setItem(LOG_KEY, JSON.stringify(doneLog));
}

// ---------- 입력한 문장에서 날짜, 과목, 중요도, 반복 읽기 ----------

function weekdayFrom(name, start) {
  const offset = (WEEKDAYS.indexOf(name) - toDate(start).getDay() + 7) % 7;
  return addDays(start, offset);
}

function monthDay(month, day) {
  const now = new Date();
  let date = new Date(now.getFullYear(), month - 1, day);
  if (toKey(date) < today()) date = new Date(now.getFullYear() + 1, month - 1, day);
  return date.getMonth() === month - 1 && date.getDate() === Number(day) ? toKey(date) : "";
}

function nextMonday() { return weekdayFrom("월", addDays(today(), 1)); }

// [읽는 값, 찾을 표현, 결과를 만드는 함수]
const RULES = [
  ["repeat", "매주\\s+([월화수목금토일])요일", function (m) { return { repeat: "weekly", due: weekdayFrom(m[1], today()) }; }],
  ["repeat", "매일", function () { return { repeat: "daily" }; }],
  ["repeat", "평일마다", function () { return { repeat: "weekdays" }; }],
  ["repeat", "매주", function () { return { repeat: "weekly" }; }],
  ["due", "다음\\s?주\\s+([월화수목금토일])요일(?:까지)?", function (m) { return { due: weekdayFrom(m[1], nextMonday()) }; }],
  ["due", "([월화수목금토일])요일(?:까지)?", function (m) { return { due: weekdayFrom(m[1], today()) }; }],
  ["due", "오늘(?:까지)?", function () { return { due: today() }; }],
  ["due", "내일(?:까지)?", function () { return { due: addDays(today(), 1) }; }],
  ["due", "모레(?:까지)?", function () { return { due: addDays(today(), 2) }; }],
  ["due", "(\\d{1,2})(?:/|월\\s?)(\\d{1,2})일?(?:까지)?", function (m) { return { due: monthDay(m[1], m[2]) }; }],
  ["subject", "#(\\S{1,20})", function (m) { return { subject: m[1] }; }],
  ["priority", "!(높음|중간|낮음)", function (m) { return { priority: { 높음: 3, 중간: 2, 낮음: 1 }[m[1]] }; }]
].map(function (rule) {
  return { field: rule[0], pattern: new RegExp("(?:^|\\s)" + rule[1] + "(?=\\s|$)"), read: rule[2] };
});

// skip에 적힌 칸은 직접 고친 칸이므로 문장에서 읽지 않습니다.
function parse(text, skip) {
  const found = {};
  RULES.forEach(function (rule) {
    if (skip[rule.field] || rule.field in found) return;
    const match = text.match(rule.pattern);
    if (!match) return;
    const values = rule.read(match);
    if (!values[rule.field]) return; // 2/30처럼 없는 날짜
    Object.assign(found, values);
    text = text.replace(match[0], " ");
  });
  found.text = text.replace(/\s+/g, " ").trim();
  return found;
}

// 반복하는 할 일에는 시작 날짜가 필요합니다.
function firstDue(repeat) {
  const day = toDate(today()).getDay();
  if (repeat === "weekdays" && (day === 0 || day === 6)) return nextMonday();
  return today();
}

function nextDue(todo) {
  let due = todo.due;
  do {
    due = addDays(due, todo.repeat === "weekly" ? 7 : 1);
  } while (due <= today() || (todo.repeat === "weekdays" && [0, 6].includes(toDate(due).getDay())));
  return due;
}

// ---------- 할 일 바꾸기 ----------

function addTodo(values) {
  const todo = Object.assign({
    id: newId(), text: "", done: false, doneAt: "", due: "", priority: 0, subject: "",
    repeat: "", note: "", steps: [], nextId: "", started: false
  }, values);
  if (todo.repeat && !todo.due) todo.due = firstDue(todo.repeat);
  todos.push(todo);
  save();
  return todo;
}

function toggleDone(todo) {
  todo.done = !todo.done;
  if (todo.done) {
    todo.doneAt = today();
    doneLog[todo.doneAt] = (doneLog[todo.doneAt] || 0) + 1;
    if (todo.repeat) {
      const next = Object.assign({}, todo, {
        id: newId(), done: false, doneAt: "", nextId: "", started: false, due: nextDue(todo),
        steps: todo.steps.map(function (step) { return { text: step.text, done: false }; })
      });
      todo.nextId = next.id;
      todos.push(next);
    }
  } else {
    if (doneLog[todo.doneAt]) doneLog[todo.doneAt] -= 1;
    todos = todos.filter(function (other) { return other.id !== todo.nextId || other.done; });
    todo.doneAt = "";
    todo.nextId = "";
  }
  save();
}

// ---------- 모아 보기 ----------

function isForToday(todo) {
  return todo.done ? todo.doneAt === today() : todo.due !== "" && todo.due <= today();
}

function compareDue(a, b) {
  return (a.due || "9999").localeCompare(b.due || "9999") || comparePriority(a, b);
}

function comparePriority(a, b) {
  return PRIORITY_ORDER.indexOf(a.priority) - PRIORITY_ORDER.indexOf(b.priority);
}

function todayCounts() {
  const open = todos.filter(function (todo) { return !todo.done && isForToday(todo); }).length;
  const done = doneLog[today()] || 0;
  return { open: open, done: done };
}

// 오늘 아직 끝낸 일이 없어도 어제까지 이어진 기록은 셉니다.
function streakDays() {
  let streak = 0;
  let day = doneLog[today()] ? today() : addDays(today(), -1);
  while (doneLog[day]) {
    streak += 1;
    day = addDays(day, -1);
  }
  return streak;
}

function streakText() {
  const streak = streakDays();
  return streak ? streak + "일째 이어 가고 있어요" : "오늘 하나를 끝내면 기록이 시작돼요";
}

function weekItems() {
  return [6, 5, 4, 3, 2, 1, 0].map(function (ago) {
    const key = addDays(today(), -ago);
    const count = doneLog[key] || 0;
    const item = element("li", (count ? "active" : "") + (ago ? "" : " is-today"));
    item.append(element("b", "", count), WEEKDAYS[toDate(key).getDay()]);
    return item;
  });
}

// 과목마다 색이 다른 배지를 만듭니다. 색은 과목이 처음 나온 순서로 정합니다.
function createBadge(todo) {
  const subjects = Array.from(new Set(todos.map(function (other) { return other.subject; }).filter(Boolean)));
  const tint = todo.subject ? subjects.indexOf(todo.subject) % 5 + 1 : 0;
  const badge = element("span", "badge tint-" + tint, Array.from(todo.subject || todo.text)[0]);
  badge.setAttribute("aria-hidden", "true");
  return badge;
}

// 다른 탭에서 바꿨거나, 켜 둔 채로 날짜가 바뀌면 다시 그립니다.
function watchChanges(onChange) {
  let shownDay = today();
  window.addEventListener("storage", function () {
    todos = readTodos();
    doneLog = readJson(LOG_KEY, {});
    onChange();
  });
  document.addEventListener("visibilitychange", function () {
    if (document.hidden || shownDay === today()) return;
    shownDay = today();
    onChange();
  });
}
