import { defineFunction } from '@aws-amplify/backend';

// The function is in the data resource group because the data schema
// refers to it and it reads and writes the data tables.
export const gameFunction = defineFunction({
  name: 'game',
  entry: './handler.ts',
  resourceGroupName: 'data',
  timeoutSeconds: 15,
  memoryMB: 512,
});
