import { ApiError } from "../errors.js";

function issueMessage(issue) {
  if (issue.code === "unrecognized_keys") return `Недопустимые поля: ${issue.keys.join(", ")}.`;
  if (issue.code === "custom") return issue.message;

  const field = issue.path.join(".");
  return field ? `Проверьте поле «${field}».` : "Передайте JSON-объект с корректными полями.";
}

export function validate(schema, source = "body") {
  return (req, res, next) => {
    const result = schema.safeParse(req[source]);

    if (!result.success) {
      const message = issueMessage(result.error.issues[0]);
      return next(new ApiError(400, "VALIDATION_ERROR", message));
    }

    res.locals[source] = result.data;
    next();
  };
}
