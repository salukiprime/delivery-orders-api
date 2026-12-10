const byId = (id) => document.getElementById(id);
const statusLabels = {
  NEW: "Новый",
  ASSIGNED: "Курьер назначен",
  IN_TRANSIT: "В пути",
  DELIVERED: "Доставлен",
};
const nextSteps = {
  ASSIGNED: { status: "IN_TRANSIT", label: "Начать доставку" },
  IN_TRANSIT: { status: "DELIVERED", label: "Подтвердить вручение" },
};
const dateFormat = new Intl.DateTimeFormat("ru", { dateStyle: "medium", timeStyle: "short" });
const sessionKey = "delivery-session";
const ordersPerPage = 20;
const dispatchFilters = { status: "", limit: ordersPerPage };
const state = {
  session: null,
  sessionScope: null,
  listRequest: null,
  detailRequest: null,
  orders: [],
  couriers: [],
  selectedId: null,
  selectedOrder: null,
};

const loginForm = byId("login-form");
const registerForm = byId("register-form");
const orderForm = byId("order-form");
const addressForm = byId("address-form");
const deleteForm = byId("delete-form");
const assignmentForm = byId("assignment-form");
const nextButton = byId("next-status");
const orderList = byId("orders-list");

function notice(id, message = "", error = false) {
  const element = byId(id);
  element.textContent = message;
  element.dataset.error = error;
  element.hidden = !message;
}

function emptyState(id, message = "") {
  const element = byId(id);
  element.textContent = message;
  element.hidden = !message;
}

async function api(path, { method = "GET", data, publicRequest = false, signal } = {}) {
  const session = state.session;
  const headers = { Accept: "application/json" };
  if (data) headers["Content-Type"] = "application/json";
  if (!publicRequest) {
    headers.Authorization = `Bearer ${session.accessToken}`;
    const sessionSignal = state.sessionScope.signal;
    signal = signal ? AbortSignal.any([sessionSignal, signal]) : sessionSignal;
  }

  let response;
  try {
    response = await fetch(`/api${path}`, {
      method, headers, signal, body: data ? JSON.stringify(data) : undefined,
    });
  } catch (error) {
    if (error.name === "AbortError") throw error;
    throw new Error("Не удалось связаться с сервером. Попробуйте ещё раз.");
  }

  const body = await response.json();
  if (!response.ok) {
    if (response.status === 401 && !publicRequest && state.session === session) {
      signOut("Сеанс завершён. Войдите снова.");
      throw new DOMException("Сеанс завершён", "AbortError");
    }
    throw new Error(body.error?.message ?? "Не удалось выполнить запрос.");
  }
  return body;
}

async function runAction(button, errorId, action) {
  if (button.disabled) return;
  button.disabled = true;
  notice(errorId);

  try {
    await action();
  } catch (error) {
    if (error.name !== "AbortError") notice(errorId, error.message, true);
  } finally {
    button.disabled = false;
  }
}

function onSubmit(form, errorId, action) {
  form.addEventListener("submit", (event) => {
    event.preventDefault();
    const data = Object.fromEntries(new FormData(form));
    runAction(form.querySelector('button[type="submit"]'), errorId, () => action(data));
  });
}

function isDispatcher() {
  return state.session.user.role === "admin";
}

function setAuthMode(register) {
  loginForm.hidden = register;
  registerForm.hidden = !register;
  byId("auth-title").textContent = register ? "Регистрация клиента" : "Вход в систему";
  byId("show-login").setAttribute("aria-pressed", String(!register));
  byId("show-register").setAttribute("aria-pressed", String(register));
  notice("auth-message");
}

function restoreSession() {
  try {
    const stored = JSON.parse(sessionStorage.getItem(sessionKey));
    if (typeof stored?.accessToken === "string" && ["user", "admin"].includes(stored.user?.role)) return stored;
  } catch {
    // The login form is also usable when browser storage is unavailable.
  }
  return null;
}

function storeSession(session) {
  try {
    if (session) sessionStorage.setItem(sessionKey, JSON.stringify(session));
    else sessionStorage.removeItem(sessionKey);
  } catch {
    // The active tab can continue with an in-memory session.
  }
}

async function startSession(session) {
  state.session = session;
  state.sessionScope = new AbortController();
  storeSession(session);
  byId("workspace").hidden = false;
  byId("account").hidden = false;
  byId("auth-view").hidden = true;
  byId("account-name").textContent = session.user.name;
  byId("account-role").textContent = isDispatcher() ? "Диспетчер" : "Клиент";
  byId("orders-title").textContent = isDispatcher() ? "Кабинет диспетчера" : "Мои заказы";
  byId("workspace-nav").hidden = isDispatcher();
  byId("new-order").hidden = isDispatcher();
  byId("dispatch-overview").hidden = !isDispatcher();
  byId("dispatch-filters").hidden = !isDispatcher();
  resetDispatchFilters();
  showSection("orders");
  emptyState("list-state", "Загружаем заказы…");
  await refreshOrders();
}

function signOut(message = "") {
  state.sessionScope?.abort();
  state.listRequest?.abort();
  state.detailRequest?.abort();
  state.session = null;
  state.orders = [];
  state.couriers = [];
  state.selectedId = null;
  state.selectedOrder = null;
  storeSession(null);
  document.querySelectorAll("dialog[open]").forEach((dialog) => dialog.close());
  orderList.replaceChildren();
  byId("addresses-list").replaceChildren();
  byId("order-count").hidden = true;
  showDetailState("Выберите заказ из списка.");
  byId("workspace").hidden = true;
  byId("account").hidden = true;
  byId("auth-view").hidden = false;
  loginForm.reset();
  registerForm.reset();
  setAuthMode(false);
  notice("auth-message", message, Boolean(message));
  loginForm.elements.email.focus();
}

function showSection(section) {
  const addresses = section === "addresses";
  byId("addresses-view").hidden = !addresses;
  byId("orders-view").hidden = addresses;
  byId("addresses-nav").setAttribute("aria-pressed", String(addresses));
  byId("orders-nav").setAttribute("aria-pressed", String(!addresses));
  notice("workspace-message");
}

function shortId(id) {
  return `№ ${id.slice(0, 8)}`;
}

function formatAddress(address) {
  const parts = [address.city, address.street, `д. ${address.building}`];
  if (address.apartment) parts.push(`кв. ${address.apartment}`);
  return parts.join(", ");
}

function setStatusLabel(element, status) {
  element.dataset.status = status;
  element.textContent = statusLabels[status];
}

function bindChoices(select, values, label, placeholder, value = "") {
  const prompt = new Option(placeholder, "", true, true);
  prompt.disabled = true;
  select.replaceChildren(prompt, ...values.map((item) => new Option(label(item), item.id)));
  if (value) select.value = value;
}

function resetDispatchFilters() {
  dispatchFilters.status = "";
  dispatchFilters.limit = ordersPerPage;
  byId("dispatch-search").value = "";
  byId("dispatch-courier").value = "";
  byId("dispatch-sort").value = "newest";
  byId("dispatch-overview").replaceChildren();
  byId("dispatch-refresh").hidden = true;
  byId("dispatch-more").hidden = true;
  byId("dispatch-reset").hidden = true;
}

function dispatchOrders() {
  const query = byId("dispatch-search").value.trim().toLocaleLowerCase("ru");
  const courierId = byId("dispatch-courier").value;
  const oldestFirst = byId("dispatch-sort").value === "oldest";
  const courierNames = new Map(state.couriers.map((courier) => [courier.id, courier.name]));
  byId("dispatch-reset").hidden = !(query || courierId || dispatchFilters.status || oldestFirst);

  const orders = state.orders.filter((order) => {
    if (dispatchFilters.status && order.status !== dispatchFilters.status) return false;
    if (courierId === "unassigned" ? order.courierId : courierId && order.courierId !== courierId) return false;
    const searchable = [order.id, shortId(order.id), order.description, courierNames.get(order.courierId)];
    return !query || searchable.some((value) => value?.toLocaleLowerCase("ru").includes(query));
  });
  return oldestFirst ? orders.reverse() : orders;
}

function renderDispatchOverview() {
  const totals = { "": state.orders.length, NEW: 0, ASSIGNED: 0, IN_TRANSIT: 0, DELIVERED: 0 };
  for (const { status } of state.orders) totals[status]++;
  const overview = byId("dispatch-overview");
  if (!overview.childElementCount) {
    const labels = { "": "Все заказы", NEW: "Новые", ASSIGNED: "Назначены", IN_TRANSIT: "В пути", DELIVERED: "Доставлены" };
    for (const [status, label] of Object.entries(labels)) {
      const button = document.createElement("button");
      button.type = "button";
      button.className = "dispatch-stat";
      button.dataset.status = status;
      const title = document.createElement("span");
      title.textContent = label;
      button.append(title, document.createElement("strong"));
      overview.append(button);
    }
  }
  for (const button of overview.children) {
    button.lastElementChild.textContent = String(totals[button.dataset.status]);
    button.setAttribute("aria-pressed", String(dispatchFilters.status === button.dataset.status));
  }
}

function updateCourierFilter() {
  const select = byId("dispatch-courier");
  const previous = select.value;
  select.replaceChildren(
    new Option("Все курьеры", ""),
    new Option("Без курьера", "unassigned"),
    ...state.couriers.map((courier) => new Option(courier.name, courier.id)),
  );
  if ([...select.options].some((option) => option.value === previous)) select.value = previous;
}

function renderOrders() {
  const dispatcher = isDispatcher();
  const matches = dispatcher ? dispatchOrders() : state.orders;
  const visibleOrders = dispatcher ? matches.slice(0, dispatchFilters.limit) : matches;
  if (dispatcher) renderDispatchOverview();
  const count = byId("order-count");
  count.hidden = !dispatcher && matches.length === 0;
  count.textContent = dispatcher ? `${visibleOrders.length} из ${matches.length}` : String(matches.length);
  byId("dispatch-more").hidden = visibleOrders.length >= matches.length;
  const emptyMessage = dispatcher ? "Заказы появятся после оформления клиентом." : "Здесь появятся ваши заказы.";
  emptyState("list-state", matches.length ? "" : state.orders.length ? "По этим фильтрам заказов нет." : emptyMessage);

  const template = byId("order-row");
  const courierNames = new Map(state.couriers.map((courier) => [courier.id, courier.name]));
  const rows = visibleOrders.map((order) => {
    const row = template.content.firstElementChild.cloneNode(true);
    const button = row.querySelector("button");
    button.dataset.id = order.id;
    button.setAttribute("aria-pressed", String(state.selectedId === order.id));
    row.querySelector(".order-reference").textContent = shortId(order.id);
    row.querySelector("strong").textContent = order.description;
    const date = row.querySelector("time");
    date.dateTime = order.createdAt;
    date.textContent = dateFormat.format(new Date(order.createdAt));
    const courier = row.querySelector(".row-courier");
    courier.hidden = !dispatcher;
    if (dispatcher) courier.textContent = courierNames.get(order.courierId) ?? "Без курьера";
    setStatusLabel(row.querySelector(".status"), order.status);
    return row;
  });
  orderList.replaceChildren(...rows);
}

function showDetailState(message) {
  state.selectedOrder = null;
  byId("order-detail").hidden = true;
  byId("copy-order-id").hidden = true;
  emptyState("detail-state", message);
}

function renderDetail(order) {
  state.selectedOrder = order;
  byId("order-detail").hidden = false;
  emptyState("detail-state");
  notice("detail-message");
  const reference = byId("detail-reference");
  reference.textContent = `${shortId(order.id)} · ${dateFormat.format(new Date(order.createdAt))}`;
  reference.title = order.id;
  byId("detail-description").textContent = order.description;
  setStatusLabel(byId("detail-status"), order.status);
  byId("detail-pickup").textContent = formatAddress(order.pickupAddress);
  byId("detail-delivery").textContent = formatAddress(order.deliveryAddress);
  const courierLine = byId("detail-courier");
  courierLine.textContent = order.courier ? `${order.courier.name} · ` : "Ожидает назначения";
  if (order.courier) {
    const phone = document.createElement("a");
    phone.href = `tel:${order.courier.phone.replace(/[^+\d]/g, "")}`;
    phone.textContent = order.courier.phone;
    courierLine.append(phone);
  }

  const statuses = Object.keys(statusLabels);
  const currentStatus = statuses.indexOf(order.status);
  byId("order-steps").replaceChildren(...statuses.map((status, index) => {
    const step = document.createElement("li");
    step.textContent = statusLabels[status];
    if (index < currentStatus) step.dataset.step = "done";
    if (index === currentStatus) step.setAttribute("aria-current", "step");
    return step;
  }));

  const dispatcher = isDispatcher();
  byId("copy-order-id").hidden = !dispatcher;
  byId("client-actions").hidden = dispatcher || order.status !== "NEW";
  assignmentForm.hidden = !dispatcher || order.status !== "NEW" || state.couriers.length === 0;
  if (!assignmentForm.hidden) {
    const active = new Map();
    for (const item of state.orders) {
      if (nextSteps[item.status]) active.set(item.courierId, (active.get(item.courierId) ?? 0) + 1);
    }
    const byLoad = [...state.couriers].sort((a, b) => (active.get(a.id) ?? 0) - (active.get(b.id) ?? 0));
    bindChoices(assignmentForm.elements.courierId, byLoad,
      (courier) => `${courier.name} · активных ${active.get(courier.id) ?? 0}`, "Выберите курьера");
  } else if (dispatcher && order.status === "NEW") {
    notice("detail-message", "В справочнике пока нет курьеров.");
  }

  const next = nextSteps[order.status];
  nextButton.hidden = !dispatcher || !next;
  nextButton.textContent = next?.label ?? "";
}

async function selectOrder(id) {
  state.detailRequest?.abort();
  state.selectedId = id;
  for (const button of orderList.querySelectorAll("button")) {
    button.setAttribute("aria-pressed", String(button.dataset.id === id));
  }

  if (!id) {
    showDetailState("Выберите заказ из списка.");
    return;
  }

  const request = new AbortController();
  state.detailRequest = request;
  showDetailState("Загружаем карточку…");
  try {
    const { order } = await api(`/orders/${id}`, { signal: request.signal });
    if (!request.signal.aborted) renderDetail(order);
  } catch (error) {
    if (error.name !== "AbortError") showDetailState(error.message);
  }
}

async function refreshOrders() {
  state.listRequest?.abort();
  const request = new AbortController();
  state.listRequest = request;
  const [result, courierResult] = await Promise.all([
    api("/orders", { signal: request.signal }),
    isDispatcher() ? api("/couriers", { signal: request.signal }) : null,
  ]);
  if (request.signal.aborted) return;

  state.orders = result.orders;
  state.couriers = courierResult?.couriers ?? [];
  if (isDispatcher()) {
    updateCourierFilter();
    const refreshTime = byId("dispatch-refresh");
    const now = new Date();
    refreshTime.dateTime = now.toISOString();
    refreshTime.textContent = `Обновлено в ${now.toLocaleTimeString("ru", { hour: "2-digit", minute: "2-digit" })}`;
    refreshTime.hidden = false;
  }
  const candidates = isDispatcher() ? dispatchOrders() : state.orders;
  const selected = state.orders.find((order) => order.id === state.selectedId) ?? candidates[0];
  state.selectedId = selected?.id;
  renderOrders();
  await selectOrder(state.selectedId);
}

function updateDispatchFilters() {
  dispatchFilters.limit = ordersPerPage;
  renderOrders();
  const matches = dispatchOrders();
  if (!matches.slice(0, dispatchFilters.limit).some((order) => order.id === state.selectedId)) {
    void selectOrder(matches[0]?.id);
  }
}

function renderAddresses(addresses) {
  emptyState("addresses-state", addresses.length ? "" : "Добавьте адреса, которые будете использовать в заказах.");
  byId("addresses-list").replaceChildren(...addresses.map((address) => {
    const item = document.createElement("li");
    item.textContent = formatAddress(address);
    return item;
  }));
}

async function openOrderForm(order) {
  const { addresses } = await api("/addresses");
  if (addresses.length === 0) {
    showSection("addresses");
    renderAddresses(addresses);
    notice("workspace-message", "Добавьте адреса, чтобы оформить заказ.");
    return;
  }

  orderForm.reset();
  orderForm.dataset.id = order?.id ?? "";
  orderForm.elements.description.value = order?.description ?? "";
  bindChoices(orderForm.elements.pickupAddressId, addresses, formatAddress, "Выберите адрес забора", order?.pickupAddressId);
  bindChoices(orderForm.elements.deliveryAddressId, addresses, formatAddress, "Выберите адрес доставки", order?.deliveryAddressId);
  byId("order-form-title").textContent = order ? "Изменить заказ" : "Новый заказ";
  byId("order-submit").textContent = order ? "Сохранить заказ" : "Создать заказ";
  notice("order-message");
  byId("order-dialog").showModal();
}

function recordOrder(order, select = true) {
  state.listRequest?.abort();
  const index = state.orders.findIndex((item) => item.id === order.id);
  if (index === -1) state.orders.unshift(order);
  else state.orders[index] = order;

  if (select || state.selectedId === order.id) {
    state.detailRequest?.abort();
    state.selectedId = order.id;
    renderDetail(order);
  }
  renderOrders();
}

byId("show-login").onclick = () => setAuthMode(false);
byId("show-register").onclick = () => setAuthMode(true);
byId("logout").onclick = () => signOut();

onSubmit(loginForm, "auth-message", async (data) => {
  const session = await api("/auth/login", { method: "POST", data, publicRequest: true });
  loginForm.reset();
  await runAction(byId("refresh-orders"), "workspace-message", () => startSession(session));
});

onSubmit(registerForm, "auth-message", async (data) => {
  const { user } = await api("/auth/register", { method: "POST", data, publicRequest: true });
  registerForm.reset();
  setAuthMode(false);
  loginForm.elements.email.value = user.email;
  loginForm.elements.password.focus();
  notice("auth-message", "Аккаунт создан. Войдите с выбранным паролем.");
});

byId("orders-nav").onclick = () => showSection("orders");
byId("addresses-nav").onclick = (event) => {
  showSection("addresses");
  runAction(event.currentTarget, "workspace-message", async () => {
    emptyState("addresses-state", "Загружаем адреса…");
    renderAddresses((await api("/addresses")).addresses);
  });
};
byId("refresh-orders").onclick = (event) => runAction(event.currentTarget, "workspace-message", refreshOrders);
byId("dispatch-overview").onclick = (event) => {
  const button = event.target.closest("button[data-status]");
  if (!button) return;
  dispatchFilters.status = button.dataset.status;
  updateDispatchFilters();
};
byId("dispatch-search").oninput = updateDispatchFilters;
byId("dispatch-courier").onchange = updateDispatchFilters;
byId("dispatch-sort").onchange = updateDispatchFilters;
byId("dispatch-reset").onclick = () => {
  dispatchFilters.status = "";
  byId("dispatch-search").value = "";
  byId("dispatch-courier").value = "";
  byId("dispatch-sort").value = "newest";
  updateDispatchFilters();
  byId("dispatch-search").focus();
};
byId("dispatch-more").onclick = () => {
  const firstNew = dispatchFilters.limit;
  dispatchFilters.limit += ordersPerPage;
  renderOrders();
  orderList.children[firstNew]?.querySelector("button").focus();
};
byId("copy-order-id").onclick = (event) => {
  runAction(event.currentTarget, "detail-message", async () => {
    const order = state.selectedOrder;
    await navigator.clipboard.writeText(order.id);
    if (state.selectedOrder?.id === order.id) notice("detail-message", "ID заказа скопирован.");
  });
};
byId("new-order").onclick = (event) => runAction(event.currentTarget, "workspace-message", () => openOrderForm());

byId("new-address").onclick = () => {
  addressForm.reset();
  notice("address-message");
  byId("address-dialog").showModal();
};

onSubmit(addressForm, "address-message", async (data) => {
  await api("/addresses", { method: "POST", data: { ...data, apartment: data.apartment.trim() || null } });
  byId("address-dialog").close();
  notice("workspace-message", "Адрес сохранён.");
  try {
    renderAddresses((await api("/addresses")).addresses);
  } catch (error) {
    if (error.name !== "AbortError") notice("workspace-message", error.message, true);
  }
});

orderList.addEventListener("click", async (event) => {
  const button = event.target.closest("button[data-id]");
  if (!button) return;
  await selectOrder(button.dataset.id);
  if (state.selectedId === button.dataset.id && matchMedia("(max-width: 700px)").matches) {
    byId("detail-title").scrollIntoView({ block: "start" });
  }
});

byId("edit-order").onclick = (event) => {
  const order = state.selectedOrder;
  runAction(event.currentTarget, "detail-message", () => openOrderForm(order));
};

onSubmit(orderForm, "order-message", async (data) => {
  const id = orderForm.dataset.id;
  const method = id ? "PATCH" : "POST";
  const { order } = await api(id ? `/orders/${id}` : "/orders", { method, data });
  byId("order-dialog").close();
  recordOrder(order);
  notice("workspace-message", id ? "Заказ обновлён." : "Заказ оформлен.");
});

byId("request-delete").onclick = () => {
  const order = state.selectedOrder;
  deleteForm.dataset.id = order.id;
  byId("delete-description").textContent = `${shortId(order.id)} · ${order.description}`;
  notice("delete-message");
  byId("delete-dialog").showModal();
};

onSubmit(deleteForm, "delete-message", async () => {
  const id = deleteForm.dataset.id;
  await api(`/orders/${id}`, { method: "DELETE" });
  state.listRequest?.abort();
  byId("delete-dialog").close();
  state.orders = state.orders.filter((order) => order.id !== id);
  renderOrders();
  notice("workspace-message", "Заказ удалён.");
  await selectOrder(state.orders[0]?.id);
});

onSubmit(assignmentForm, "detail-message", async (data) => {
  const id = state.selectedOrder.id;
  const { order } = await api(`/orders/${id}/assignment`, { method: "PATCH", data });
  recordOrder(order, false);
  if (state.selectedId === order.id) notice("detail-message", "Курьер назначен.");
});

nextButton.onclick = () => runAction(nextButton, "detail-message", async () => {
  const { id, status } = state.selectedOrder;
  const data = { status: nextSteps[status].status };
  const { order } = await api(`/orders/${id}/status`, { method: "PATCH", data });
  recordOrder(order, false);
  if (state.selectedId === order.id) notice("detail-message", `Статус обновлён. ${statusLabels[order.status]}.`);
});

for (const dialog of document.querySelectorAll("dialog")) {
  const submit = dialog.querySelector('button[type="submit"]');
  dialog.addEventListener("cancel", (event) => {
    if (submit.disabled) event.preventDefault();
  });
  dialog.querySelector("[data-close]").onclick = () => {
    if (!submit.disabled) dialog.close();
  };
}

const session = restoreSession();
if (session) runAction(byId("refresh-orders"), "workspace-message", () => startSession(session));
