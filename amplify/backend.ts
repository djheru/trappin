import { defineBackend } from '@aws-amplify/backend';
import { auth } from './auth/resource';
import { data } from './data/resource';
import { gameFunction } from './functions/game/resource';

defineBackend({
  auth,
  data,
  gameFunction,
});
