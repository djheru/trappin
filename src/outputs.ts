// The file amplify_outputs.json is made when you run the Amplify sandbox or
// deploy the backend. If the file is not there, the app offers guest play only.
const found = import.meta.glob('../amplify_outputs.json', { eager: true, import: 'default' });

export const amplifyOutputs = Object.values(found)[0] as Record<string, unknown> | undefined;
