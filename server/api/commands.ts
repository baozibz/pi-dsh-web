// HTTP commands are also callable without opening a network listener.
// Keep legacy, dynamically shaped form data confined to the API layer.
export type Fields = Record<string, any>;
export type Commands = Record<string, (input: Fields) => unknown>;
