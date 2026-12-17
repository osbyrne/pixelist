import { Effect, Layer, Schema } from "effect";
import { Command, Component } from "effect/ui";
import { Html, BrowserHost } from "effect/ui/html";
import * as stylex from "@stylexjs/stylex";
import { s } from "./styles";
import { Model, Msg, initial, defaults, grid, type State } from "./model";
import { editor } from "./editor";
import "./base.css";

const browser = editor();
const perform = Command.make(
  "Editor",
  {
    args: {
      action: Schema.Literals(["render", "png", "video", "compare", "choose"]),
      state: Model,
    },
  },
  ({ action, state }) =>
    Effect.sync(() => {
      const editor = browser.current;
      switch (action) {
        case "render":
          editor?.render(state);
          break;
        case "compare":
          editor?.compare(state.original);
          break;
        case "png":
          editor?.png(state.name);
          break;
        case "video":
          editor?.video(state);
          break;
        case "choose":
          document.getElementById("upload")?.click();
          break;
      }
      return Component.noop;
    }),
);

const App = Html.component({
  name: "Pixelist",
  model: Model,
  message: Msg,
}).make({
  init: () => initial,
  subscriptions: () => [browser.subscription],
  update: ($, msg) => {
    const m = $.model;
    function run(
      action: "render" | "png" | "video" | "compare" | "choose",
      patch: Partial<State> = {},
    ) {
      const state = { ...m, ...patch, playingAxis: 0 };
      return $.set(state).run(perform.make({ action, state }));
    }
    function render(patch: Partial<State>) {
      const state = { ...m, ...patch };
      if (!state.width) return m;
      return run("render", {
        ...patch,
        axis: grid(state).count,
        ready: false,
        original: false,
      });
    }
    return Msg.match(msg, {
      Loaded: ({ name, width, height }) =>
        render({ ...defaults, name, width, height, error: "" }),
      Ready: () => $.evolve({ ready: true }),
      Drag: ({ active }) => $.evolve({ drag: active }),
      Error: ({ error }) => $.evolve({ error }),
      Progress: ({ value }) => $.evolve({ progress: value }),
      Tick: ({ axis }) => $.evolve({ playingAxis: axis }),
      Axis: ({ value }) => render({ axis: value }),
      Saturation: ({ value }) => render({ saturation: value }),
      Sample: ({ method }) => render({ method }),
      Reset: () => render(defaults),
      Compare: () => run("compare", { original: !m.original }),
      Png: () => run("png"),
      Video: () => run("video", { progress: 0, error: "" }),
      Choose: () => run("choose"),
    });
  },
  view: (h, m) => {
    const { cols, rows, long, count } = grid(m, m.playingAxis || m.axis);
    const slider =
      long === 1 ? 0 : Math.round((1000 * Math.log(count)) / Math.log(long));
    const icon = (id: string, kind?: "header" | "label") =>
      h.svg
        .class(
          stylex.props(
            s.icon,
            kind === "header" && s.headerIcon,
            kind === "label" && s.labelIcon,
          ).className,
        )
        .attr("aria-hidden", "true")
        .children(h.use.attr("href", "/icons.svg#" + id));
    function range(
      id: "sizeInput" | "count" | "saturation",
      glyph: string,
      title: string,
      value: number,
      output: string,
      text: string,
    ) {
      const size = id === "sizeInput";
      const input = h.input
        .id(id)
        .class(stylex.props(s.range).className)
        .attrs({ type: "range", min: "0", max: "1000", "aria-valuetext": text })
        .value(String(value))
        .style({ "--fill": value / 10 + "%" })
        .on("input", ({ value }) =>
          id === "saturation"
            ? Msg.Saturation({ value: Number(value) })
            : Msg.Axis({
                value:
                  long **
                  (size ? 1 - Number(value) / 1000 : Number(value) / 1000),
              }),
        );
      if (id !== "saturation")
        input.on(
          "keydown",
          ({ key }) => {
            const direction =
              key === "ArrowRight" || key === "ArrowUp"
                ? 1
                : key === "ArrowLeft" || key === "ArrowDown"
                  ? -1
                  : 0;
            return direction
              ? Msg.Axis({ value: m.axis + (size ? -direction : direction) })
              : undefined;
          },
          { preventDefault: true },
        );
      return h.div
        .class(stylex.props(s.group, !size && s.divided).className)
        .children(
          h.label
            .class(stylex.props(s.row, s.label).className)
            .attr("for", id)
            .children(
              icon(glyph, "label"),
              title,
              h.output
                .id(output)
                .class(stylex.props(s.mono, s.output).className)
                .attr("title", id === "count" ? cols + " × " + rows : text)
                .children(text),
            ),
          input,
        );
    }
    const encoding = m.progress >= 0;
    return h.div.class(stylex.props(s.page).className).children(
      h.header.class(stylex.props(s.row, s.header).className).children(
        h.div.class(stylex.props(s.row, s.brand).className).children(
          h.svg
            .class(stylex.props(s.logo).className)
            .attrs({ viewBox: "0 0 32 32", "aria-hidden": "true" })
            .children(
              h.path.attrs({
                fill: "currentColor",
                d: "M0 0h19v6h7v7h6v6h-6v6H13v7H0z",
              }),
              h.path.attrs({ fill: "white", d: "M8 9h9v8H8z" }),
              h.path.attrs({ fill: "#fa5523", d: "M23 0h9v9h-9z" }),
            ),
          "Pixelist",
        ),
        h.input
          .id("upload")
          .attrs({ hidden: "", type: "file", accept: "image/*" }),
        h.button
          .id("choose")
          .class(stylex.props(s.row, s.button, s.action).className)
          .on("click", Msg.Choose())
          .children(icon("open", "header"), "Open image"),
        h.button
          .id("mp4")
          .class(stylex.props(s.row, s.button, s.action).className)
          .attrs({
            disabled: !m.width || encoding ? "" : undefined,
            title:
              "Download a 2.5-second loop from one pixel to full resolution and back",
          })
          .on("click", Msg.Video())
          .children(
            icon("save", "header"),
            encoding
              ? m.progress
                ? "Generating " + m.progress + "%"
                : "Generating…"
              : "Download MP4",
          ),
        h.button
          .id("download")
          .class(stylex.props(s.row, s.button, s.action, s.dark).className)
          .attr("disabled", m.ready ? undefined : "")
          .on("click", Msg.Png())
          .children(icon("save", "header"), "Download PNG"),
      ),
      h.main.class(stylex.props(s.main).className).children(
        h.section.class(stylex.props(s.panel, s.workspace).className).children(
          h.div.class(stylex.props(s.row, s.toolbar).className).children(
            icon("file"),
            h.strong
              .id("filename")
              .class(stylex.props(s.filename).className)
              .children(m.name),
            h.span
              .id("dimensions")
              .class(stylex.props(s.mono, s.dimensions).className)
              .children(m.width ? m.width + " × " + m.height : ""),
            h.button
              .id("compare")
              .class(
                stylex.props(s.row, s.button, s.compare, m.original && s.dark)
                  .className,
              )
              .attr("aria-pressed", m.original ? "true" : "false")
              .on("click", Msg.Compare())
              .children(icon("eye"), "Original"),
          ),
          h.div
            .id("stage")
            .class(stylex.props(s.stage).className)
            .children(
              h.canvas
                .id("preview")
                .class(stylex.props(s.media).className)
                .attr("aria-label", "Pixelated image preview"),
              h.video.class(stylex.props(s.media).className).attr("hidden", ""),
              m.drag
                ? h.div
                    .id("drop")
                    .class(stylex.props(s.drop).className)
                    .children("Drop image here")
                : null,
            ),
        ),
        h.section
          .class(stylex.props(s.row, s.panel, s.controls).className)
          .attr("aria-label", "Pixel settings")
          .children(
            range(
              "sizeInput",
              "size",
              "Pixel size",
              1000 - slider,
              "sizeValue",
              Number((long / count).toFixed(1)) + " px",
            ),
            range(
              "count",
              "grid",
              "Pixel count",
              slider,
              "total",
              (cols * rows).toLocaleString("en-US"),
            ),
            range(
              "saturation",
              "sat",
              "Saturation",
              m.saturation,
              "percent",
              m.saturation + "%",
            ),
            h.div.class(stylex.props(s.group, s.divided).className).children(
              h.div
                .id("sampling")
                .class(stylex.props(s.row, s.label).className)
                .children(icon("sample", "label"), "Color sampling"),
              h.div
                .class(stylex.props(s.row, s.toggle).className)
                .attrs({ role: "group", "aria-labelledby": "sampling" })
                .children(
                  ...(["average", "median"] as const).map((method) =>
                    h.button
                      .id(method)
                      .class(
                        stylex.props(
                          s.row,
                          s.button,
                          s.option,
                          m.method === method && s.selected,
                        ).className,
                      )
                      .attr(
                        "aria-pressed",
                        m.method === method ? "true" : "false",
                      )
                      .on("click", Msg.Sample({ method }))
                      .children(method === "average" ? "Average" : "Median"),
                  ),
                ),
            ),
            h.button
              .id("restore")
              .class(stylex.props(s.row, s.button, s.restore).className)
              .attrs({
                title: "Reset settings",
                "aria-label": "Reset settings",
              })
              .on("click", Msg.Reset())
              .children(
                icon("reset"),
                h.span
                  .class(stylex.props(s.resetText).className)
                  .children("Reset settings"),
              ),
          ),
        h.p
          .id("message")
          .class(stylex.props(s.message).className)
          .attr("role", "status")
          .children(m.error),
      ),
    );
  },
});
Effect.runFork(
  Layer.launch(BrowserHost.mount(App, {}, document.getElementById("app")!)),
);
