const VIEWS = {
  open: { name: "남은 할 일", test: function (todo) { return !todo.done; } },
  today: { name: "오늘", test: function (todo) { return !todo.done && isForToday(todo); } },
  doing: { name: "진행 중", test: function (todo) { return !todo.done && todo.started; } },
  important: { name: "중요", test: function (todo) { return !todo.done && todo.priority === 3; } },
  done: { name: "완료", test: function (todo) { return todo.done; } }
};
const STATUSES = { complete: "완료", doing: "진행 중", ready: "시작 전" };

const $ = function (id) { return document.getElementById(id); };

const form = $("todo-form");
const input = $("todo-input");
const dialog = $("detail");
const fields = { due: $("add-due"), priority: $("add-priority"), subject: $("add-subject"), repeat: $("add-repeat") };

let view = "open";
let subjectFilter = "";
let selectedId = "";
let touched = {};         // 추가 칸 중에서 직접 고친 칸
let undoState = null;
let toastTimer = null;

// ---------- 추가 칸 ----------

function fillSelect(select, options, order) {
  order.forEach(function (value) { select.add(new Option(options[value], value)); });
}

function fillFields() {
  const found = parse(input.value, touched);
  const defaults = { due: view === "today" ? today() : "", priority: view === "important" ? 3 : 0, subject: subjectFilter, repeat: "" };
  Object.keys(fields).forEach(function (name) {
    if (!touched[name]) fields[name].value = found[name] || defaults[name];
  });
  return found;
}

// ---------- 되돌리기 ----------

// 바꾸기 전의 목록과 기록을 기억해 둡니다.
function changeWithUndo(message, change) {
  undoState = JSON.stringify({ todos: todos, doneLog: doneLog });
  change();
  save();
  render();
  $("toast-text").textContent = message;
  $("toast").hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(hideToast, 8000);
}

function hideToast() {
  $("toast").hidden = true;
  undoState = null;
}

function removeTodos(message, shouldRemove) {
  changeWithUndo(message, function () {
    todos = todos.filter(function (todo) { return !shouldRemove(todo); });
  });
}

// ---------- 할 일 정보 ----------

function statusOf(todo) {
  if (todo.done) return "complete";
  return todo.started ? "doing" : "ready";
}

function stepCount(todo) {
  const done = todo.steps.filter(function (step) { return step.done; }).length;
  return done + "/" + todo.steps.length;
}

function nextStep(todo) {
  return todo.steps.find(function (step) { return !step.done; });
}

function subjectNames() {
  return Array.from(new Set(todos.map(function (todo) { return todo.subject; }).filter(Boolean))).sort();
}

function matchesFilters(todo) {
  const word = $("search").value.trim().toLowerCase();
  const content = [todo.text, todo.subject, todo.note].concat(todo.steps.map(function (step) { return step.text; }));
  return (!subjectFilter || todo.subject === subjectFilter) && content.join("\n").toLowerCase().includes(word);
}

function visibleTodos() {
  const items = todos.filter(function (todo) { return VIEWS[view].test(todo) && matchesFilters(todo); });
  const sort = $("sort").value;
  return items.sort(function (a, b) {
    if (view === "done") return b.doneAt.localeCompare(a.doneAt);
    if (sort === "priority") return comparePriority(a, b) || compareDue(a, b);
    if (sort === "subject" && a.subject !== b.subject) {
      return !a.subject - !b.subject || a.subject.localeCompare(b.subject); // 과목 없음은 맨 뒤
    }
    return compareDue(a, b);
  });
}

// ---------- 화면 그리기 ----------

function toggleButton(text, pressed, onClick) {
  const node = button(text, "", onClick);
  node.setAttribute("aria-pressed", pressed);
  node.dataset.focus = "filter-" + text;
  return node;
}

function renderFilters() {
  const names = subjectNames();
  if (!names.includes(subjectFilter)) subjectFilter = "";

  $("views").replaceChildren(...Object.keys(VIEWS).map(function (key) {
    const node = toggleButton(VIEWS[key].name, view === key, function () {
      view = key;
      fillFields();
      render();
    });
    node.append(element("span", "", todos.filter(VIEWS[key].test).length));
    return node;
  }));

  $("subjects").replaceChildren(...names.map(function (name) {
    return toggleButton("#" + name, subjectFilter === name, function () {
      subjectFilter = subjectFilter === name ? "" : name;
      fillFields();
      render();
    });
  }));
  $("subject-options").replaceChildren(...names.map(function (name) { return new Option(name, name); }));
}

function cell(className, main, sub) {
  const node = element("td", className);
  node.append(main);
  if (sub) node.append(element("small", "", sub));
  return node;
}

function createNameCell(todo) {
  const box = element("div", "name");
  const checkbox = element("input");
  checkbox.type = "checkbox";
  checkbox.checked = todo.done;
  checkbox.setAttribute("aria-label", todo.text + " 완료");
  checkbox.addEventListener("change", function () {
    changeWithUndo(todo.done ? "다시 할 일로 돌려놨어요." : "할 일을 끝냈어요!", function () { toggleDone(todo); });
  });

  const text = element("div");
  const title = button(todo.text, "", function () {});
  title.dataset.focus = "row-" + todo.id;
  const notes = [todo.subject ? "#" + todo.subject : "과목 없음"];
  if (todo.repeat) notes.push(REPEATS[todo.repeat] + " 반복");
  if (todo.note) notes.push("메모 있음");
  text.append(title, element("small", "", notes.join(" · ")));
  box.append(checkbox, createBadge(todo), text);
  return cell("", box);
}

function createStatusCell(todo) {
  const status = statusOf(todo);
  if (todo.done) {
    return cell("", element("span", "status complete", STATUSES.complete), todo.doneAt && shortDate(todo.doneAt) + "에 끝냄");
  }
  const pill = button(STATUSES[status], "status " + status, function () {
    todo.started = !todo.started;
    save();
    render();
  });
  pill.title = todo.started ? "누르면 시작 전으로 바꿔요" : "누르면 진행 중으로 바꿔요";
  pill.dataset.focus = "status-" + todo.id;
  const step = nextStep(todo);
  return cell("", pill, step && "다음: " + step.text);
}

function createDueCell(todo) {
  if (!todo.due) return cell("muted", "-");
  if (todo.done) return cell("muted", shortDate(todo.due));
  const due = dueText(todo.due);
  return cell("", element("span", daysUntil(todo.due) < 0 ? "late" : "", due[0]), due[1]);
}

function createRow(todo) {
  const row = element("tr", (todo.done ? "done" : "") + (todo.id === selectedId ? " is-selected" : ""));
  const priorityClass = { 3: "high", 2: "middle", 0: "muted", 1: "muted" }[todo.priority];
  row.append(
    createNameCell(todo),
    cell("number" + (todo.steps.length ? "" : " muted"), todo.steps.length ? stepCount(todo) : "-"),
    createStatusCell(todo),
    cell(priorityClass, PRIORITIES[todo.priority]),
    createDueCell(todo)
  );
  row.addEventListener("click", function (event) {
    if (event.target.closest("input, .status")) return;
    selectedId = todo.id;
    render();
  });
  return row;
}

function renderTable() {
  const items = visibleTodos();
  if (!items.some(function (todo) { return todo.id === selectedId; })) {
    selectedId = items.length ? items[0].id : "";
  }
  $("todo-list").replaceChildren(...items.map(createRow));
  $("table").hidden = items.length === 0;

  let message = "조건에 맞는 할 일이 없어요.";
  if (todos.length === 0) message = "아직 할 일이 없어요. 위에 첫 할 일을 적어 보세요.";
  else if (view === "open" && todos.every(function (todo) { return todo.done; })) message = "남은 할 일이 없어요. 잘했어요!";
  $("empty").textContent = message;
  $("empty").hidden = items.length > 0;

  const total = todos.filter(VIEWS[view].test).length;
  const order = view === "done" ? "최근에 끝낸 순" : $("sort").selectedOptions[0].text;
  $("showing").textContent = items.length ? total + "개 중 " + items.length + "개 표시 · " + order : "";
  renderBulkAction(items);
  renderSelected(items.find(function (todo) { return todo.id === selectedId; }));
}

function renderBulkAction(items) {
  const late = items.filter(function (todo) { return !todo.done && todo.due && daysUntil(todo.due) < 0; });
  const actions = [];
  if (view === "done" && items.length) {
    actions.push(button("완료한 할 일 " + items.length + "개 지우기", "text-button", function () {
      removeTodos("완료한 할 일 " + items.length + "개를 지웠어요.", function (todo) { return items.includes(todo); });
    }));
  } else if (late.length) {
    actions.push(button("지난 할 일 " + late.length + "개를 오늘로 옮기기 ›", "text-button", function () {
      changeWithUndo("지난 할 일을 오늘로 옮겼어요.", function () {
        late.forEach(function (todo) { todo.due = today(); });
      });
    }));
  }
  $("bulk").replaceChildren(...actions);
}

function renderSelected(todo) {
  $("selected").hidden = !todo;
  if (!todo) return;
  const facts = [todo.text];
  if (todo.subject) facts.push(todo.subject);
  if (todo.due && !todo.done) facts.push(dueText(todo.due)[0]);
  if (todo.steps.length) facts.push("단계 " + stepCount(todo));
  const step = nextStep(todo);
  const text = element("div", "text");
  text.append(
    element("b", "", facts.join(" · ")),
    element("small", "", todo.note || (step ? "다음 단계: " + step.text : "메모와 단계를 추가할 수 있어요"))
  );
  const open = button("자세히 열기 ›", "", function () { openDetail(todo); });
  open.dataset.focus = "open-detail";
  $("selected").replaceChildren(createBadge(todo), text, open);
}

function renderStats() {
  const counts = todayCounts();
  let message = "오늘 할 일 " + (counts.open + counts.done) + "개 중 " + counts.done + "개를 끝냈어요.";
  if (counts.open === 0) message = counts.done ? "오늘 할 일 " + counts.done + "개를 모두 끝냈어요!" : "오늘까지인 할 일이 없어요.";
  $("summary").textContent = message;

  $("total").textContent = "할 일 " + todos.length + "개";
  const segments = [];
  const legend = Object.keys(STATUSES).map(function (status) {
    const count = todos.filter(function (todo) { return statusOf(todo) === status; }).length;
    if (count) {
      const segment = element("span", status);
      segment.style.flex = count;
      segment.title = STATUSES[status] + " " + count + "개";
      segments.push(segment);
    }
    return element("li", status, STATUSES[status] + " " + count);
  });
  $("bar").replaceChildren(...(segments.length ? segments : [element("span", "none")]));
  $("legend").replaceChildren(...legend);

  $("streak").textContent = streakText();
  $("week").replaceChildren(...weekItems());
}

function render() {
  // 다시 그린 뒤에도 키보드 위치를 유지합니다.
  const focusKey = document.activeElement && document.activeElement.dataset.focus;
  renderFilters();
  renderTable();
  renderStats();
  if (focusKey) {
    const target = document.querySelector('[data-focus="' + CSS.escape(focusKey) + '"]');
    if (target) target.focus();
  }
}

// ---------- 자세히 ----------

function labeled(text, control, className) {
  const label = element("label", className || "", text);
  label.append(control);
  return label;
}

function openDetail(todo) {
  dialog.replaceChildren(...createDetail(todo));
  dialog.showModal();
}

function createDetail(todo) {
  function changed() {
    save();
    render();
  }

  function control(node, name) {
    node.value = todo[name];
    node.addEventListener("change", function () {
      const value = node.value.trim();
      if (name === "text" && !value) {
        node.value = todo.text; // 제목은 비울 수 없음
        return;
      }
      todo[name] = name === "priority" ? Number(value) : value;
      if (name === "repeat" && value && !todo.due) todo.due = due.value = firstDue(value);
      if (name === "due" && !value) todo.repeat = repeat.value = "";
      changed();
    });
    return node;
  }

  const title = element("input");
  title.type = "text";
  title.maxLength = 200;
  const due = element("input");
  due.type = "date";
  const priority = element("select");
  fillSelect(priority, PRIORITIES, PRIORITY_ORDER);
  const subject = element("input");
  subject.type = "text";
  subject.maxLength = 20;
  subject.setAttribute("list", "subject-options");
  const repeat = element("select");
  fillSelect(repeat, REPEATS, Object.keys(REPEATS));
  const note = element("textarea");

  const grid = element("div", "fields");
  grid.append(
    labeled("마감일", control(due, "due")),
    labeled("중요도", control(priority, "priority")),
    labeled("과목", control(subject, "subject")),
    labeled("반복", control(repeat, "repeat"))
  );

  const actions = element("div", "detail-actions");
  actions.append(
    button("이 할 일 삭제", "text-button danger", function () {
      dialog.close();
      removeTodos("할 일을 삭제했어요.", function (other) { return other.id === todo.id; });
    }),
    button("닫기", "primary", function () { dialog.close(); })
  );

  return [
    element("h2", "", "할 일 자세히"),
    labeled("할 일", control(title, "text"), "wide"),
    grid,
    element("h3", "", "단계로 나누기"),
    createSteps(todo, changed),
    labeled("메모", control(note, "note"), "wide"),
    actions
  ];
}

function createSteps(todo, changed) {
  const box = element("div");
  const items = element("ul", "steps");

  function renderSteps() {
    items.replaceChildren(...todo.steps.map(function (step) {
      const item = element("li", step.done ? "done" : "");
      const label = element("label");
      const checkbox = element("input");
      checkbox.type = "checkbox";
      checkbox.checked = step.done;
      checkbox.addEventListener("change", function () {
        step.done = checkbox.checked;
        if (step.done) todo.started = true;
        item.classList.toggle("done", step.done);
        changed();
      });
      label.append(checkbox, element("span", "", step.text));
      const remove = button("삭제", "text-button danger", function () {
        todo.steps.splice(todo.steps.indexOf(step), 1);
        renderSteps();
        changed();
      });
      remove.setAttribute("aria-label", step.text + " 단계 삭제");
      item.append(label, remove);
      return item;
    }));
  }

  const stepForm = element("form", "step-form");
  const stepInput = element("input");
  stepInput.type = "text";
  stepInput.maxLength = 100;
  stepInput.placeholder = "예: 1단원 읽기";
  stepInput.setAttribute("aria-label", "새 단계");
  stepForm.append(stepInput, element("button", "", "단계 추가"));
  stepForm.addEventListener("submit", function (event) {
    event.preventDefault();
    const text = stepInput.value.trim();
    if (!text) return;
    todo.steps.push({ text: text, done: false });
    stepInput.value = "";
    renderSteps();
    changed();
  });

  renderSteps();
  box.append(items, stepForm);
  return box;
}

// ---------- 이벤트 ----------

input.addEventListener("input", fillFields);

Object.keys(fields).forEach(function (name) {
  fields[name].addEventListener("input", function () {
    touched[name] = true;
    fillFields();
  });
});

form.addEventListener("submit", function (event) {
  event.preventDefault();
  const typed = input.value.trim();
  if (!typed) {
    input.focus();
    return;
  }
  const found = fillFields();
  const todo = addTodo({
    text: found.text || typed,
    due: fields.due.value,
    priority: Number(fields.priority.value),
    subject: fields.subject.value.trim().replace(/^#/, ""),
    repeat: fields.repeat.value
  });

  // 방금 추가한 할 일이 필터에 가려지지 않게 하고 선택해 둡니다.
  $("search").value = "";
  if (!VIEWS[view].test(todo)) view = "open";
  if (todo.subject !== subjectFilter) subjectFilter = "";
  selectedId = todo.id;

  input.value = "";
  touched = {};
  fillFields();
  render();
  input.focus();
});

$("search").addEventListener("input", render);
$("sort").addEventListener("change", render);

// "/"를 누르면 검색으로 이동합니다.
document.addEventListener("keydown", function (event) {
  if (event.key !== "/" || dialog.open || event.target.closest("input, select, textarea")) return;
  event.preventDefault();
  $("search").focus();
});

// 바깥쪽 어두운 부분을 누르면 닫습니다.
dialog.addEventListener("mousedown", function (event) {
  const box = dialog.getBoundingClientRect();
  const isInside = event.clientX >= box.left && event.clientX <= box.right && event.clientY >= box.top && event.clientY <= box.bottom;
  if (event.target === dialog && !isInside) dialog.close();
});

$("undo").addEventListener("click", function () {
  const before = JSON.parse(undoState);
  todos = before.todos;
  doneLog = before.doneLog;
  hideToast();
  save();
  render();
});

watchChanges(function () {
  dialog.close();
  hideToast();
  fillFields();
  render();
});

fillSelect(fields.priority, PRIORITIES, PRIORITY_ORDER);
fillSelect(fields.repeat, REPEATS, Object.keys(REPEATS));
fillFields();
render();
