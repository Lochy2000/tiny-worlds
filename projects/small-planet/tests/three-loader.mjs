// three-loader.mjs: maps the bare 'three' import to the local
// stub so the harness can run the real modules in Node.
export async function resolve(specifier, context, nextResolve) {
  if (specifier === 'three') {
    return {
      url: new URL('./three-stub.mjs', import.meta.url).href,
      shortCircuit: true
    };
  }
  return nextResolve(specifier, context);
}
