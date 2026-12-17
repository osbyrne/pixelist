import { Schema } from "effect";
import { UiSchema } from "effect/ui";

const method = Schema.Literals(["average", "median"]);
export const Model = Schema.Struct({
  name: Schema.String,
  width: Schema.Number,
  height: Schema.Number,
  axis: Schema.Number,
  saturation: Schema.Number,
  method,
  original: Schema.Boolean,
  drag: Schema.Boolean,
  ready: Schema.Boolean,
  progress: Schema.Number,
  playingAxis: Schema.Number,
  error: Schema.String,
});
export type State = typeof Model.Type;
export const defaults = {
  axis: 112,
  saturation: 100,
  method: "average",
  original: false,
  playingAxis: 0,
} as const;
export const initial: State = {
  ...defaults,
  name: "Loading image…",
  width: 0,
  height: 0,
  drag: false,
  ready: false,
  progress: -1,
  error: "",
};
export const Msg = UiSchema.TaggedEnum({
  Loaded: { name: Schema.String, width: Schema.Number, height: Schema.Number },
  Drag: { active: Schema.Boolean },
  Error: { error: Schema.String },
  Ready: {},
  Progress: { value: Schema.Number },
  Tick: { axis: Schema.Number },
  Axis: { value: Schema.Number },
  Saturation: { value: Schema.Number },
  Sample: { method },
  Reset: {},
  Compare: {},
  Png: {},
  Video: {},
  Choose: {},
});
export type Message = typeof Msg.Type;
export function grid(m: State, axis = m.axis) {
  const long = Math.max(m.width, m.height, 1);
  const count = Math.max(1, Math.min(long, Math.round(axis)));
  return {
    cols: Math.max(1, Math.round((m.width * count) / long)),
    rows: Math.max(1, Math.round((m.height * count) / long)),
    long,
    count,
  };
}
