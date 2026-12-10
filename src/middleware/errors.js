import { ApiError } from "../errors.js";

const requestErrors = {
  "entity.parse.failed": [400, "INVALID_JSON", "Тело запроса содержит некорректный JSON."],
  "entity.too.large": [413, "PAYLOAD_TOO_LARGE", "Тело запроса превышает допустимый размер."],
  "charset.unsupported": [415, "UNSUPPORTED_MEDIA_TYPE", "Отправьте JSON в кодировке UTF-8."],
  "encoding.unsupported": [415, "UNSUPPORTED_MEDIA_TYPE", "Кодировка тела запроса не поддерживается."],
  "request.aborted": [400, "INVALID_REQUEST", "Запрос был прерван."],
  "request.size.invalid": [400, "INVALID_REQUEST", "Размер тела запроса не совпадает с Content-Length."],
};

export function notFound(req, res, next) {
  next(new ApiError(404, "ROUTE_NOT_FOUND", "Маршрут не найден."));
}

export function handleError(error, req, res, next) {
  if (res.headersSent) return next(error);

  if (error instanceof URIError && error.status === 400) {
    error = new ApiError(400, "VALIDATION_ERROR", "Некорректный параметр пути.");
  } else if (Object.hasOwn(requestErrors, error.type)) {
    error = new ApiError(...requestErrors[error.type]);
  } else if (!(error instanceof ApiError)) {
    console.error("Ошибка обработки запроса", { method: req.method, code: error.code ?? error.name });
    error = new ApiError(500, "INTERNAL_ERROR", "Произошла внутренняя ошибка сервера.");
  }

  if (error.status === 401 && error.code !== "INVALID_CREDENTIALS") {
    res.set("WWW-Authenticate", "Bearer");
  }

  res.status(error.status).json({ error: { code: error.code, message: error.message } });
}
