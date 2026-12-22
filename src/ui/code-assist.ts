import { acceptCompletion, autocompletion } from "@codemirror/autocomplete";
import { javascriptLanguage } from "@codemirror/lang-javascript";
import { isolateHistory } from "@codemirror/commands";
import { numericControl } from "../lib/controls";
import { foldGutter, foldInside, foldKeymap, foldNodeProp, indentOnInput } from "@codemirror/language";
import { highlightSelectionMatches } from "@codemirror/search";
import { EditorState, Prec } from "@codemirror/state";
import { drawSelection, EditorView, hoverTooltip, keymap, showPanel, tooltips } from "@codemirror/view";
import { callHelp, orderedProposals, parameterNames, proposesArguments, symbolHelp, type SuggestionOrder } from "../lib/code-assist";

export const studioLanguage = javascriptLanguage.configure({ props: [foldNodeProp.add({ ArgList: foldInside })] });

const quickInfo = hoverTooltip((view, pos, side) => {
  const target = symbolHelp(view.state, pos, side);
  if (!target) return null;
  return { pos: target.from, end: target.to, above: true, create() {
    const dom = document.createElement("div"), name = document.createElement("code");
    dom.className = "atlas-symbol-help";
    name.textContent = target.help.signature;
    dom.append(name, document.createTextNode(target.help.summary));
    return { dom };
  } };
}, { hoverTime: 400 });

const argumentPanel = showPanel.of(view => {
  const dom = document.createElement("div");
  dom.className = "cm-call-help";
  dom.setAttribute("aria-label", "Function parameters");
  let previous = "";
  function refresh() {
    const current = view.hasFocus || dom.contains(document.activeElement) ? callHelp(view.state, view.state.selection.main.head) : null;
    dom.hidden = !current;
    if (!current) return;
    const { help, argument } = current;
    const knob = numericControl(view.state, current);
    const key = help.signature + "/" + argument + "/" + (knob?.from ?? "");
    const slider = dom.querySelector("input");
    if (key === previous && slider && knob) {
      slider.value = knob.raw;
      dom.querySelector("output")!.value = knob.raw + knob.unit;
    }
    if (key === previous) return;
    previous = key;
    const signature = document.createElement("code"), params = parameterNames(help.signature);
    signature.append(help.name + "(");
    for (const [i, param] of params.entries()) {
      if (i) signature.append(", ");
      if (i === argument || ((param.startsWith("...") || param === "…") && argument >= i)) {
        const active = document.createElement("strong");
        active.textContent = param;
        signature.append(active);
      } else signature.append(param);
    }
    signature.append(")");
    dom.replaceChildren(signature, document.createTextNode(help.summary));
    if (knob) {
      const strip = document.createElement("label"), output = document.createElement("output");
      const input = document.createElement("input");
      strip.className = "parameter-control";
      input.type = "range";
      input.setAttribute("aria-label", "Adjust " + knob.name);
      input.min = String(knob.min); input.max = String(knob.max);
      input.step = String(knob.step); input.value = knob.raw;
      output.value = knob.raw + knob.unit;
      input.oninput = () => { output.value = input.value + knob.unit; };
      input.onchange = () => {
        const now = numericControl(view.state);
        if (!now || now.name !== knob.name || now.from !== knob.from || Number(now.raw) === Number(input.value)) return;
        const insert = input.value;
        view.dispatch({ changes: { from: now.from, to: now.to, insert }, selection: { anchor: now.from + insert.length },
          annotations: isolateHistory.of("full"), userEvent: "input.parameter" });
      };
      strip.append(input, output);
      dom.prepend(strip);
    }
  }
  refresh();
  return { dom, update(update) {
    if (update.docChanged || update.selectionSet || update.focusChanged) refresh();
  } };
});

export function codeAssistance(suggestionOrder: () => SuggestionOrder) {
  return [
    studioLanguage, indentOnInput(), foldGutter(), keymap.of(foldKeymap),
    EditorState.allowMultipleSelections.of(true), drawSelection(), highlightSelectionMatches(),
    tooltips({ parent: document.body }), quickInfo, argumentPanel,
    autocompletion({ override: [context => orderedProposals(context, suggestionOrder())], maxRenderedOptions: 60, activateOnTypingDelay: 100, interactionDelay: 0,
      activateOnCompletion: option => option.type !== "snippet" && proposesArguments(option.label),
      tooltipClass: () => "atlas-completions" }),
    Prec.high(keymap.of([{ key: "Tab", run: acceptCompletion }])),
  ];
}
