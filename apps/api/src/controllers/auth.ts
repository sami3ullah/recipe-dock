import { createFactory } from "hono/factory";

const factory = createFactory();

export const loginController = factory.createHandlers((c) => {
  return c.json({ message: "Login not implemented yet" }, 501);
});

export const logoutController = factory.createHandlers((c) => {
  return c.json({ message: "Logout not implemented yet" }, 501);
});

export const signupController = factory.createHandlers((c) => {
  return c.json({ message: "Sign up not implemented yet" }, 501);
});
