# REST API службы доставки

Клиент сохраняет адреса, оформляет заказ и отслеживает доставку. Диспетчер видит все заказы, назначает курьера и отмечает этапы доставки. Сервер написан на JavaScript ES Modules с Express 5, Prisma 7 и PostgreSQL.

## Локальный запуск

Требования — Node.js 22.18+ в ветке 22 или Node.js 24, npm и PostgreSQL 16 или новее.

1. Подключитесь к локальному PostgreSQL от имени администратора, например через `psql -U postgres -d postgres`, и выполните команды для создания роли и базы.

   ```sql
   CREATE ROLE delivery LOGIN PASSWORD 'delivery_dev';
   CREATE DATABASE delivery_orders OWNER delivery;
   ```

2. Скопируйте настройки и сгенерируйте секрет подписи.

   ```sh
   cp .env.example .env
   node -e 'console.log(require("node:crypto").randomBytes(32).toString("hex"))'
   ```

   Впишите выведенное значение в `JWT_SECRET`. Задайте собственный `SEED_ADMIN_PASSWORD` длиной от 8 до 128 символов. При необходимости измените `SEED_ADMIN_EMAIL`, `PORT` и `DATABASE_URL`. Если учётные данные PostgreSQL содержат специальные символы, закодируйте их в URL.

3. Установите зависимости из lock-файла, сгенерируйте Prisma Client, примените миграцию, заполните справочник и запустите API.

   ```sh
   npm ci
   npm run db:generate
   npm run db:migrate
   npm run db:seed
   npm start
   ```

Откройте `http://127.0.0.1:3000` в браузере. API доступен по адресу `http://127.0.0.1:3000/api`. Для перезапуска при изменении серверных исходников используйте `npm run dev`. Войти как диспетчер можно с `SEED_ADMIN_EMAIL` и `SEED_ADMIN_PASSWORD`. Повторный запуск seed обновляет пароль диспетчера и сохраняет по одной записи на каждого тестового курьера.

## Демонстрация в браузере

В кабинете диспетчера карточки над очередью переключают фильтр статуса. Поиск принимает номер заказа, описание или имя курьера. Фильтры статуса и курьера можно сочетать с поиском и сортировкой. При назначении рядом с именами курьеров видно число их активных заказов.

1. Нажмите **Регистрация**, создайте аккаунт клиента и войдите с выбранным паролем.
2. В **Адресной книге** добавьте адрес забора и адрес вручения. Откройте **Заказы**, нажмите **Новый заказ** и выберите адреса.
3. Выйдите из аккаунта и войдите как диспетчер с данными из `.env`. Откройте заявку, выберите курьера и нажмите **Назначить курьера**. Затем нажмите **Начать доставку** и **Подтвердить вручение**.
4. Войдите снова как клиент, чтобы увидеть статус **Доставлен**. Для демонстрации изменения и удаления оформите ещё один заказ и оставьте его в статусе **Новый**.

## Автоматическая проверка API в Postman

Импортируйте [коллекцию запросов](postman/delivery-orders.postman_collection.json). В переменных коллекции задайте `adminPassword` из `.env` и при необходимости поправьте `adminEmail` и `baseUrl`. Запустите все папки по порядку в Collection Runner. Коллекция регистрирует двух клиентов с уникальными email, сохраняет токены и идентификаторы, проверяет права и проводит заказ до вручения. Изменение и удаление демонстрируются на отдельном новом заказе. Каждый запуск оставляет в тестовой базе созданных клиентов, их адреса и доставленный заказ.

## Доступ и форматы

Для запросов с телом используйте `Content-Type: application/json`. Для закрытых маршрутов передавайте `Authorization: Bearer <accessToken>`. Токен действует один час. Идентификаторы имеют формат UUID, время возвращается в ISO 8601. Список заказов отсортирован по убыванию времени создания.

| Метод и путь | Кто может вызвать | Успех и данные ответа | Ошибки |
|---|---|---|---|
| `POST /api/auth/register` | Любой | `201` · `{ "user": User }` | `400` поля, `409` занятый email |
| `POST /api/auth/login` | Любой | `200` · `{ "accessToken": "…", "user": User }` | `400` поля, `401` неверные данные входа |
| `POST /api/addresses` | Клиент | `201` · `{ "address": Address }` | `400` поля, `401`, `403` |
| `GET /api/addresses` | Клиент | `200` · `{ "addresses": [Address] }` | `401`, `403` |
| `POST /api/orders` | Клиент | `201` · `{ "order": OrderDetails }` | `400` поля, `401`, `403`, `404` недоступный адрес |
| `GET /api/orders` | Клиент, диспетчер | `200` · `{ "orders": [Order] }` | `401` |
| `GET /api/orders/:id` | Владелец, диспетчер | `200` · `{ "order": OrderDetails }` | `400` UUID, `401`, `404` недоступный заказ |
| `PATCH /api/orders/:id` | Владелец | `200` · `{ "order": OrderDetails }` | `400` поля или UUID, `401`, `403`, `404` недоступный заказ или адрес, `409` заказ уже обрабатывается |
| `DELETE /api/orders/:id` | Владелец | `200` · `{ "id": "…", "deleted": true }` | `400` UUID, `401`, `403`, `404` недоступный заказ, `409` заказ уже обрабатывается |
| `GET /api/couriers` | Диспетчер | `200` · `{ "couriers": [Courier] }` | `401`, `403` |
| `PATCH /api/orders/:id/assignment` | Диспетчер | `200` · `{ "order": OrderDetails }` | `400` поля или UUID, `401`, `403`, `404` заказ или курьер, `409` заказ уже обрабатывается |
| `PATCH /api/orders/:id/status` | Диспетчер | `200` · `{ "order": OrderDetails }` | `400` поля или UUID, `401`, `403`, `404` заказ, `409` недопустимый переход |

Маршруты `GET` и `DELETE` вызываются без тела. Значение `:id` берётся из `order.id`. Клиентский список содержит только собственные заказы, диспетчерский — все. Неправильная роль даёт `403`. Для клиента чужой объект недоступен по ID и возвращает `404`.

### Регистрация и вход

Тело `POST /api/auth/register`

```json
{ "name": "Анна", "email": "anna@example.test", "password": "Courier-demo-24" }
```

Пример ответа `201`

```json
{
  "user": {
    "id": "23d4e63b-ca13-4226-bb6f-1647b9bd8cd2",
    "name": "Анна",
    "email": "anna@example.test",
    "role": "user"
  }
}
```

Тело `POST /api/auth/login`

```json
{ "email": "anna@example.test", "password": "Courier-demo-24" }
```

Ответ `200` содержит тот же объект `user` и строковое поле `accessToken` на верхнем уровне. Email приводится к нижнему регистру. Публичная регистрация присваивает роль `user`. Пароль хранится в виде хеша Argon2id и в ответы не попадает.

### Адресная книга

Тело `POST /api/addresses`. Поле `apartment` можно опустить или передать как `null`.

```json
{ "city": "Алматы", "street": "Абая", "building": "10", "apartment": "12" }
```

Пример ответа `201`

```json
{
  "address": {
    "id": "6c574457-21bf-48d5-8bcb-a3cd169615b2",
    "city": "Алматы",
    "street": "Абая",
    "building": "10",
    "apartment": "12"
  }
}
```

`GET /api/addresses` возвращает массив таких объектов в поле `addresses`. Если записей пока нет, ответ выглядит как `{"addresses":[]}`.

### Заказы клиента

Тело `POST /api/orders`. Используйте ID двух записей из своей адресной книги.

```json
{
  "pickupAddressId": "6c574457-21bf-48d5-8bcb-a3cd169615b2",
  "deliveryAddressId": "5655c4fa-664e-4c34-ab07-acdf23de0c57",
  "description": "Документы в конверте"
}
```

Пример ответа `201` при создании и `200` при чтении карточки

```json
{
  "order": {
    "id": "d5349290-c6ca-4153-9489-bdd651432390",
    "userId": "23d4e63b-ca13-4226-bb6f-1647b9bd8cd2",
    "pickupAddressId": "6c574457-21bf-48d5-8bcb-a3cd169615b2",
    "deliveryAddressId": "5655c4fa-664e-4c34-ab07-acdf23de0c57",
    "courierId": null,
    "description": "Документы в конверте",
    "status": "NEW",
    "createdAt": "2026-11-30T09:00:00.000Z",
    "updatedAt": "2026-11-30T09:00:00.000Z",
    "pickupAddress": {
      "id": "6c574457-21bf-48d5-8bcb-a3cd169615b2",
      "city": "Алматы",
      "street": "Абая",
      "building": "10",
      "apartment": "12"
    },
    "deliveryAddress": {
      "id": "5655c4fa-664e-4c34-ab07-acdf23de0c57",
      "city": "Алматы",
      "street": "Сатпаева",
      "building": "25А",
      "apartment": null
    },
    "courier": null
  }
}
```

У ответа на создание заголовок `Location` указывает на карточку. `GET /api/orders` возвращает массив объектов заказа в поле `orders` без вложенных полей `pickupAddress`, `deliveryAddress` и `courier`.

`PATCH /api/orders/:id` принимает хотя бы одно поле из `description`, `pickupAddressId`, `deliveryAddressId`. Например, `{"description":"Папка с документами"}`. Ответ `200` содержит обновлённую карточку. `DELETE /api/orders/:id` возвращает подтверждение вида `{"id":"d5349290-c6ca-4153-9489-bdd651432390","deleted":true}`. Изменение и удаление разрешены в статусе `NEW`.

### Действия диспетчера

Пример ответа на `GET /api/couriers`

```json
{
  "couriers": [
    { "id": "4620b552-a64e-48a4-bd06-b5a63f73bca1", "name": "Алия Садыкова", "phone": "+77000000001" }
  ]
}
```

На `PATCH /api/orders/:id/assignment` передайте `{"courierId":"4620b552-a64e-48a4-bd06-b5a63f73bca1"}`. Ответ `200` содержит карточку с `status: "ASSIGNED"`, идентификатором и вложенным объектом курьера.

На `PATCH /api/orders/:id/status` передайте сначала `{"status":"IN_TRANSIT"}`, затем `{"status":"DELIVERED"}`. Каждый успешный ответ содержит карточку с новым статусом. Полный порядок обработки — `NEW → ASSIGNED → IN_TRANSIT → DELIVERED`. Назначение курьера и переход в `ASSIGNED` выполняются одним условным обновлением. При параллельных назначениях выигрывает первое сохранённое обновление.

### Ошибки

Все ошибки имеют поля `error.code` и `error.message`. Например, запрос закрытого маршрута без токена возвращает `401`.

```json
{
  "error": {
    "code": "AUTH_REQUIRED",
    "message": "Передайте токен в заголовке Authorization."
  }
}
```

Истёкший или неверный токен даёт `401 INVALID_TOKEN`, пропуск этапа доставки — `409 STATUS_CONFLICT`. Неизвестные поля в JSON возвращают `400 VALIDATION_ERROR`. Повреждённый JSON даёт `400 INVALID_JSON`. Для тела свыше 16 КиБ сервер возвращает `413`, для неподдерживаемой кодировки — `415`. При внутреннем сбое API возвращает `500 INTERNAL_ERROR` с общим сообщением.

## ER-диаграмма

```mermaid
erDiagram
    USER ||--o{ ADDRESS : saves
    USER ||--o{ ORDER : places
    ADDRESS ||--o{ ORDER : pickup
    ADDRESS ||--o{ ORDER : delivery
    COURIER o|--o{ ORDER : handles

    USER {
        uuid id PK
        string name
        string email UK
        string passwordHash
        enum role
    }
    ADDRESS {
        uuid id PK
        uuid userId FK
        string city
        string street
        string building
        string apartment "nullable"
    }
    COURIER {
        uuid id PK
        string name
        string phone UK
    }
    ORDER {
        uuid id PK
        uuid userId FK
        uuid pickupAddressId FK
        uuid deliveryAddressId FK
        uuid courierId FK "nullable"
        string description
        enum status
        datetime createdAt
        datetime updatedAt
    }
```

Маршруты и правила доступа находятся в `src/routes`, контроллеры формируют HTTP-ответы, сервисы содержат правила работы с заказами и запросы Prisma. Схема, миграция и seed лежат в `prisma`. Карточка заказа выбирает поля заказа и связанных записей через `select` в `src/services/orders.js`.
