import { sections, searchDestinations, type SearchSection, type Destination } from "../lib/navigate";
import { esc } from "./views";

export function createNavigator(index: () => Destination[], open: (item: Destination) => void) {
  const dialog = document.createElement("dialog");
  dialog.id = "navigator";
  dialog.setAttribute("aria-label", "Go to");
  dialog.innerHTML = `<div class="go-input"><input role="combobox" aria-controls="go-list" aria-autocomplete="list" aria-expanded="true"
    aria-label="Go to" autofocus autocomplete="off" placeholder="Search tools, code, lessons and songs">
    <button aria-label="Close navigator" title="Close">Esc</button></div>
    <div class="go-tabs" role="group" aria-label="Search in">${sections.map(s => `<button>${s}</button>`).join("")}</div>
    <div id="go-list" role="listbox" aria-label="Results"></div>
    <div class="go-footer"><span role="status"></span><span>↑ ↓ Select &nbsp; PgUp PgDn &nbsp; Enter Open</span><span>Ctrl+PgUp/PgDn Category</span><span>@ Draft &nbsp; &gt; Tools</span></div>`;
  document.body.append(dialog);
  const input = dialog.querySelector("input")!;
  const list = dialog.querySelector<HTMLElement>("#go-list")!;
  const count = dialog.querySelector<HTMLElement>('[role="status"]')!;
  const tabs = [...dialog.querySelectorAll<HTMLButtonElement>(".go-tabs button")];
  let all: Destination[] = [], results: Destination[] = [], current = 0, shown = 0;
  let section: SearchSection = "All";
  function append() {
    const previous = shown;
    shown = Math.min(shown + 40, results.length);
    list.insertAdjacentHTML("beforeend", results.slice(previous, shown).map((item, offset) => {
      const i = previous + offset;
      return `<div role="option" aria-selected="false" aria-posinset="${i + 1}" aria-setsize="${results.length}" id="go-${i}" data-go="${i}"><strong>${esc(item.label)}</strong><span>${esc(item.detail)}</span><small>${item.kind}</small></div>`;
    }).join(""));
  }
  function select(index: number) {
    if (!results.length) return;
    list.children[current]?.setAttribute("aria-selected", "false");
    current = Math.max(0, Math.min(results.length - 1, index));
    while (current >= shown) append();
    const item = list.children[current];
    item.setAttribute("aria-selected", "true");
    input.setAttribute("aria-activedescendant", item.id);
    if (current === 0) list.scrollTop = 0;
    else item.scrollIntoView({ block: "nearest" });
  }
  function search() {
    for (const tab of tabs) tab.setAttribute("aria-pressed", String(tab.textContent === section));
    results = searchDestinations(all, input.value, section);
    shown = current = 0;
    list.replaceChildren();
    input.removeAttribute("aria-activedescendant");
    count.textContent = results.length ? `${results.length} result${results.length === 1 ? "" : "s"}` : "No matches";
    if (results.length) { append(); select(0); }
  }
  function choose(i: number) {
    const item = results[i];
    if (!item) return;
    dialog.close();
    open(item);
  }
  dialog.querySelector(".go-input button")!.addEventListener("click", () => dialog.close());
  function switchSection(next: SearchSection) {
    // In All, the leading shortcut is a filter, not part of the search text.
    if (section === "All" && next !== "All") input.value = input.value.replace(/^\s*[@>]\s*/, "");
    section = next;
    search();
    input.focus();
  }
  for (const [i, tab] of tabs.entries()) tab.onclick = () => switchSection(sections[i]);
  list.onscroll = () => {
    if (shown < results.length && list.scrollTop + list.clientHeight >= list.scrollHeight - 80) append();
  };
  list.onclick = e => {
    const option = (e.target as Element).closest<HTMLElement>("[data-go]");
    if (option) choose(Number(option.dataset.go));
  };
  input.oninput = search;
  input.onkeydown = e => {
    if (e.isComposing) return;
    if (e.key === "Enter") choose(current);
    else if (e.key === "ArrowDown" || e.key === "ArrowUp") select(current + (e.key === "ArrowDown" ? 1 : -1));
    else if (e.key === "PageDown" || e.key === "PageUp") {
      if (e.ctrlKey) {
        e.preventDefault();
        const step = e.key === "PageDown" ? 1 : -1;
        switchSection(sections[(sections.indexOf(section) + step + sections.length) % sections.length]);
        return;
      }
      const row = list.children[current];
      if (row) {
        const page = Math.max(1, Math.floor(list.clientHeight / row.getBoundingClientRect().height) - 1);
        select(current + (e.key === "PageDown" ? page : -page));
      }
    }
    else return;
    e.preventDefault();
  };
  dialog.addEventListener("close", () => {
    // A previous close event can arrive after the next Ctrl+K has already populated the list.
    if (dialog.open) return;
    all = [];
    results = [];
    shown = 0;
    list.replaceChildren();
  });
  return (scope: SearchSection = "All") => {
    if (dialog.open) { dialog.close(); return; }
    if (document.querySelector("dialog[open]")) return;
    all = index();
    input.value = "";
    section = scope;
    dialog.showModal();
    search();
    input.focus();
  };
}
