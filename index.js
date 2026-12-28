const TODAY_LIMIT = 6;
const UPCOMING_LIMIT = 4;

const $ = function (id) { return document.getElementById(id); };

function renderHeadline() {
  const counts = todayCounts();
  $("date").textContent = new Date().toLocaleDateString("ko-KR", { month: "long", day: "numeric", weekday: "long" });

  let message = "오늘은 무엇을 공부할까요?";
  if (counts.open) message = "오늘 할 일이 " + counts.open + "개 남았어요";
  else if (counts.done) message = "오늘 할 일을 모두 끝냈어요!";
  $("headline").textContent = message;

  $("progress").max = counts.open + counts.done || 1;
  $("progress").value = counts.done;
}

function createTodayItem(todo) {
  const item = element("li", todo.done ? "done" : "");
  const label = element("label");
  const checkbox = element("input");
  checkbox.type = "checkbox";
  checkbox.checked = todo.done;
  checkbox.addEventListener("change", function () {
    toggleDone(todo);
    render();
    const next = document.querySelector('[data-id="' + todo.id + '"]');
    if (next) next.focus();
  });
  checkbox.dataset.id = todo.id;

  const text = element("span", "text", todo.text);
  const isLate = !todo.done && daysUntil(todo.due) < 0;
  const notes = [];
  if (isLate) notes.push(dueText(todo.due)[0]);
  if (todo.subject) notes.push("#" + todo.subject);
  if (todo.priority === 3) notes.push("중요");
  if (notes.length && !todo.done) text.append(element("small", isLate ? "late" : "", notes.join(" · ")));
  label.append(checkbox, text);
  item.append(label);
  return item;
}

function renderToday() {
  const items = todos.filter(isForToday).sort(function (a, b) {
    return a.done - b.done || comparePriority(a, b) || compareDue(a, b);
  });
  const nodes = items.slice(0, TODAY_LIMIT).map(createTodayItem);
  if (items.length > TODAY_LIMIT) {
    nodes.push(element("li", "rest muted", "이 밖에 " + (items.length - TODAY_LIMIT) + "개가 더 있어요."));
  }
  $("today-list").replaceChildren(...nodes);
  $("today-empty").hidden = items.length > 0;
}

function renderUpcoming() {
  const items = todos.filter(function (todo) { return !todo.done && todo.due > today(); })
    .sort(compareDue).slice(0, UPCOMING_LIMIT);
  $("upcoming").replaceChildren(...items.map(function (todo) {
    const item = element("li");
    const text = element("span", "text", todo.text);
    text.title = todo.text;
    const when = element("span", "when");
    const due = dueText(todo.due);
    when.append(element("b", "", due[0]), element("small", "", due[1]));
    item.append(createBadge(todo), text, when);
    return item;
  }));
  $("upcoming-empty").hidden = items.length > 0;
}

// 완성된 기능의 카드만 링크로 바꿉니다.
function linkTools() {
  document.querySelectorAll("[data-tool]").forEach(function (card) {
    const page = PAGES[card.dataset.tool];
    if (page.ready) {
      const link = element("a", card.className);
      link.href = page.file;
      link.append(...card.childNodes);
      card.replaceWith(link);
    } else {
      card.querySelector("h2").append(element("small", "", "준비 중"));
    }
  });
}

function render() {
  renderHeadline();
  renderToday();
  renderUpcoming();
  $("streak").textContent = streakText();
  $("week").replaceChildren(...weekItems());
}

$("quick-add").addEventListener("submit", function (event) {
  event.preventDefault();
  const typed = $("quick-input").value.trim();
  if (typed) {
    const values = parse(typed, {});
    values.text = values.text || typed;
    if (!values.due && !values.repeat) values.due = today();
    addTodo(values);
    $("quick-input").value = "";
    render();
  }
  $("quick-input").focus();
});

linkTools();
watchChanges(render);
render();
