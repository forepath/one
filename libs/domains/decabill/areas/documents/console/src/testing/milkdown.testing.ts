/** The parts of the markdown editor that components load. The real one needs a browser. */
export const MILKDOWN = {
  crepe: {
    CrepeFeature: {},
    Crepe: class {
      readonly destroy = jest.fn(async () => undefined);
      readonly setReadonly = jest.fn();
      readonly create = jest.fn(async () => undefined);
      readonly editor = { use: jest.fn(), config: jest.fn(), action: jest.fn() };
    },
  },
  core: { editorViewCtx: 'view' },
  state: { Plugin: class {}, PluginKey: class {} },
  view: { Decoration: {}, DecorationSet: {} },
  utils: { $prose: jest.fn() },
  listener: { listener: 'listener', listenerCtx: 'listenerCtx' },
};
