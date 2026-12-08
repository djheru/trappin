import { defineAuth } from '@aws-amplify/backend';

// Players sign in with an email address and a password.
// The preferred username is the name shown on the score page.
export const auth = defineAuth({
  loginWith: {
    email: true,
  },
  userAttributes: {
    preferredUsername: {
      required: true,
      mutable: true,
    },
  },
});
