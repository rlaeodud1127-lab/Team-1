// 위쪽 메뉴에 나오는 화면 목록입니다.
// 기능을 완성하면 ready를 true로 바꾸세요. 메뉴와 첫 화면의 링크가 함께 켜집니다.
const PAGES = {
  home: {
    name: "홈",
    file: "index.html",
    ready: true
  },
  calendar: {
    name: "캘린더",
    file: "calendar.html",
    ready: false
  },
  timer: {
    name: "타이머",
    file: "timer.html",
    ready: false
  },
  todo: {
    name: "체크리스트",
    file: "todo.html",
    ready: true
  }
};

function element(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

function button(text, className, onClick) {
  const node = element("button", className, text);
  node.type = "button";
  node.addEventListener("click", onClick);
  return node;
}

// <nav class="site-nav" data-page="todo"></nav>를 메뉴로 채웁니다.
function renderNav() {
  const nav = document.querySelector(".site-nav");
  const home = element("a", "site-name", "공부 도우미");
  home.href = PAGES.home.file;
  const items = element("ul");
  Object.keys(PAGES).forEach(function (key) {
    const page = PAGES[key];
    const link = element(page.ready ? "a" : "span", "", page.name);
    if (page.ready) link.href = page.file;
    else link.append(element("small", "", "준비 중"));
    if (nav.dataset.page === key) link.setAttribute("aria-current", "page");
    const item = element("li");
    item.append(link);
    items.append(item);
  });
  nav.replaceChildren(home, items);
}

renderNav();
