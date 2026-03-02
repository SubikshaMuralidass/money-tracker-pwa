const DB_NAME = "money-tracker";
const DB_VERSION = 1;
const STORE_SETTINGS = "settings";
const STORE_EXPENSES = "expenses";

const state = {
    salary: 0,
    currency: "₹",
    expenses: [],
    filters: {
        search: "",
        category: "",
        start: "",
        end: ""
    },
    editingId: null
};

let toastTimer = null;

const elements = {
    balanceValue: document.getElementById("balanceValue"),
    salaryInput: document.getElementById("salaryInput"),
    currencySelect: document.getElementById("currencySelect"),
    saveSalaryBtn: document.getElementById("saveSalaryBtn"),
    toggleExpenseForm: document.getElementById("toggleExpenseForm"),
    expenseFormSection: document.getElementById("expenseFormSection"),
    expenseFormTitle: document.getElementById("expenseFormTitle"),
    expenseForm: document.getElementById("expenseForm"),
    expenseTitle: document.getElementById("expenseTitle"),
    expenseAmount: document.getElementById("expenseAmount"),
    expenseCategory: document.getElementById("expenseCategory"),
    expenseDate: document.getElementById("expenseDate"),
    submitExpenseBtn: document.getElementById("submitExpenseBtn"),
    cancelEditBtn: document.getElementById("cancelEditBtn"),
    expenseList: document.getElementById("expenseList"),
    expenseCount: document.getElementById("expenseCount"),
    emptyState: document.getElementById("emptyState"),
    toast: document.getElementById("toast"),
    searchInput: document.getElementById("searchInput"),
    filterCategory: document.getElementById("filterCategory"),
    filterStart: document.getElementById("filterStart"),
    filterEnd: document.getElementById("filterEnd"),
    filterForm: document.getElementById("filterForm"),
    exportBtn: document.getElementById("exportBtn"),
    importFile: document.getElementById("importFile")
};

const dbPromise = new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);

    request.onupgradeneeded = event => {
        const db = event.target.result;
        if (!db.objectStoreNames.contains(STORE_SETTINGS)) {
            db.createObjectStore(STORE_SETTINGS, { keyPath: "id" });
        }
        if (!db.objectStoreNames.contains(STORE_EXPENSES)) {
            db.createObjectStore(STORE_EXPENSES, { keyPath: "id", autoIncrement: true });
        }
    };

    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
});

async function init() {
    await ensureDefaultSettings();
    await loadSettings();
    await loadExpenses();
    wireEvents();
    setDefaultExpenseDate();
    registerServiceWorker();
}

async function ensureDefaultSettings() {
    const saved = await getSettings();
    if (!saved) {
        await saveSettings({ id: "config", salary: 0, currency: state.currency });
    }
}

async function getSettings() {
    const db = await dbPromise;
    return new Promise((resolve, reject) => {
        const tx = db.transaction(STORE_SETTINGS, "readonly");
        const request = tx.objectStore(STORE_SETTINGS).get("config");
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => reject(request.error);
    });
}

async function saveSettings(settings) {
    const db = await dbPromise;
    return new Promise((resolve, reject) => {
        const tx = db.transaction(STORE_SETTINGS, "readwrite");
        tx.objectStore(STORE_SETTINGS).put(settings);
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
    });
}

async function getAllExpenses() {
    const db = await dbPromise;
    return new Promise((resolve, reject) => {
        const tx = db.transaction(STORE_EXPENSES, "readonly");
        const request = tx.objectStore(STORE_EXPENSES).getAll();
        request.onsuccess = () => resolve(request.result || []);
        request.onerror = () => reject(request.error);
    });
}

async function addExpense(expense) {
    const db = await dbPromise;
    return new Promise((resolve, reject) => {
        const tx = db.transaction(STORE_EXPENSES, "readwrite");
        const request = tx.objectStore(STORE_EXPENSES).add(expense);
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => reject(request.error);
    });
}

async function updateExpense(expense) {
    const db = await dbPromise;
    return new Promise((resolve, reject) => {
        const tx = db.transaction(STORE_EXPENSES, "readwrite");
        tx.objectStore(STORE_EXPENSES).put(expense);
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
    });
}

async function deleteExpense(id) {
    const db = await dbPromise;
    return new Promise((resolve, reject) => {
        const tx = db.transaction(STORE_EXPENSES, "readwrite");
        tx.objectStore(STORE_EXPENSES).delete(id);
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
    });
}

async function replaceAllExpenses(records) {
    const db = await dbPromise;
    return new Promise((resolve, reject) => {
        const tx = db.transaction(STORE_EXPENSES, "readwrite");
        const store = tx.objectStore(STORE_EXPENSES);
        store.clear();
        records.forEach(record => store.put(record));
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
    });
}

async function loadSettings() {
    const saved = await getSettings();
    if (saved) {
        state.salary = Number(saved.salary) || 0;
        state.currency = saved.currency || "₹";
    }
    elements.salaryInput.value = state.salary ? state.salary : "";
    elements.currencySelect.value = state.currency;
    updateBalance();
}

async function loadExpenses() {
    const expenses = await getAllExpenses();
    state.expenses = expenses
        .map(item => ({ ...item, amount: Number(item.amount) || 0 }))
        .sort((a, b) => {
            const diff = new Date(b.date) - new Date(a.date);
            if (diff !== 0) {
                return diff;
            }
            return (b.id || 0) - (a.id || 0);
        });
    renderExpenses();
}

function wireEvents() {
    elements.saveSalaryBtn.addEventListener("click", onSaveSalary);
    elements.currencySelect.addEventListener("change", onCurrencyChange);
    elements.toggleExpenseForm.addEventListener("click", toggleExpenseForm);
    elements.expenseForm.addEventListener("submit", onSubmitExpense);
    elements.cancelEditBtn.addEventListener("click", resetExpenseForm);
    elements.expenseList.addEventListener("click", handleExpenseListAction);

    elements.searchInput.addEventListener("input", event => {
        state.filters.search = event.target.value.trim().toLowerCase();
        renderExpenses();
    });
    elements.filterCategory.addEventListener("input", event => {
        state.filters.category = event.target.value.trim().toLowerCase();
        renderExpenses();
    });
    elements.filterStart.addEventListener("change", event => {
        state.filters.start = event.target.value;
        renderExpenses();
    });
    elements.filterEnd.addEventListener("change", event => {
        state.filters.end = event.target.value;
        renderExpenses();
    });
    elements.filterForm.addEventListener("reset", () => {
        state.filters = { search: "", category: "", start: "", end: "" };
        requestAnimationFrame(renderExpenses);
    });

    elements.exportBtn.addEventListener("click", exportBackup);
    elements.importFile.addEventListener("change", importBackup);
}

async function onCurrencyChange(event) {
    state.currency = event.target.value;
    await saveSettings({ id: "config", salary: state.salary, currency: state.currency });
    updateBalance();
    showToast("Currency updated.");
}

async function onSaveSalary() {
    const salaryValue = Number(elements.salaryInput.value);
    if (Number.isNaN(salaryValue) || salaryValue < 0) {
        showToast("Salary cannot be negative.");
        return;
    }
    state.salary = salaryValue;
    await saveSettings({ id: "config", salary: state.salary, currency: state.currency });
    updateBalance();
    showToast("Salary saved.");
}

function toggleExpenseForm() {
    elements.expenseFormSection.classList.toggle("hidden");
    const isOpen = !elements.expenseFormSection.classList.contains("hidden");
    elements.toggleExpenseForm.textContent = isOpen ? "Hide Form" : "Add Expense";
}

function setDefaultExpenseDate() {
    const today = new Date().toISOString().split("T")[0];
    elements.expenseDate.value = today;
}

function resetExpenseForm() {
    elements.expenseForm.reset();
    setDefaultExpenseDate();
    state.editingId = null;
    elements.expenseFormTitle.textContent = "Add Expense";
    elements.submitExpenseBtn.textContent = "Save Expense";
    elements.cancelEditBtn.style.visibility = "hidden";
}

resetExpenseForm();

async function onSubmitExpense(event) {
    event.preventDefault();
    const title = elements.expenseTitle.value.trim();
    const amount = Number(elements.expenseAmount.value);
    const category = elements.expenseCategory.value.trim();
    const date = elements.expenseDate.value || new Date().toISOString().split("T")[0];

    if (!title) {
        showToast("Title is required.");
        return;
    }
    if (Number.isNaN(amount) || amount <= 0) {
        showToast("Enter a valid amount.");
        return;
    }

    if (state.editingId) {
        const existing = state.expenses.find(item => item.id === state.editingId);
        if (!existing) {
            showToast("Expense not found.");
            return;
        }
        const updated = { ...existing, title, amount, category, date };
        await updateExpense(updated);
        showToast("Expense updated.");
    } else {
        await addExpense({ title, amount, category, date });
        showToast("Expense added.");
    }

    await loadExpenses();
    resetExpenseForm();
}

async function handleExpenseListAction(event) {
    const button = event.target.closest("button[data-action]");
    if (!button) {
        return;
    }
    const id = Number(button.dataset.id);
    if (!id) {
        return;
    }
    if (button.dataset.action === "delete") {
        await deleteExpense(id);
        await loadExpenses();
        showToast("Expense deleted.");
    } else if (button.dataset.action === "edit") {
        startEditing(id);
    }
}

function startEditing(id) {
    const expense = state.expenses.find(item => item.id === id);
    if (!expense) {
        showToast("Expense not found.");
        return;
    }
    if (elements.expenseFormSection.classList.contains("hidden")) {
        toggleExpenseForm();
    }
    elements.expenseFormTitle.textContent = "Edit Expense";
    elements.submitExpenseBtn.textContent = "Update Expense";
    elements.cancelEditBtn.style.visibility = "visible";
    elements.expenseTitle.value = expense.title;
    elements.expenseAmount.value = expense.amount;
    elements.expenseCategory.value = expense.category || "";
    elements.expenseDate.value = expense.date;
    state.editingId = expense.id;
}

function formatAmount(value) {
    const number = Number(value) || 0;
    const sign = number < 0 ? "-" : "";
    const pretty = Math.abs(number).toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    return `${sign}${state.currency} ${pretty}`;
}

function renderExpenses() {
    const filtered = applyFilters(state.expenses);
    elements.expenseCount.textContent = filtered.length;
    elements.emptyState.style.display = filtered.length ? "none" : "block";

    const fragment = document.createDocumentFragment();
    filtered.forEach(expense => {
        const item = document.createElement("li");
        item.className = "expense-item";
        item.dataset.id = expense.id;

        const info = document.createElement("div");
        const title = document.createElement("div");
        title.className = "expense-title";
        title.textContent = expense.title;
        const meta = document.createElement("div");
        meta.className = "expense-meta";

        if (expense.category) {
            const categoryChip = document.createElement("span");
            categoryChip.className = "expense-category";
            categoryChip.textContent = expense.category;
            meta.appendChild(categoryChip);
        }

        const dateLabel = document.createElement("span");
        const parsedDate = new Date(expense.date);
        const dateText = Number.isNaN(parsedDate.getTime())
            ? expense.date
            : parsedDate.toLocaleDateString("en-IN", { year: "numeric", month: "short", day: "numeric" });
        dateLabel.textContent = dateText;
        meta.appendChild(dateLabel);

        info.appendChild(title);
        info.appendChild(meta);

        const right = document.createElement("div");
        right.className = "expense-right";
        const amount = document.createElement("div");
        amount.className = "expense-amount";
        amount.textContent = formatAmount(expense.amount);
        const actions = document.createElement("div");
        actions.className = "expense-actions";

        const editBtn = document.createElement("button");
        editBtn.type = "button";
        editBtn.dataset.action = "edit";
        editBtn.dataset.id = expense.id;
        editBtn.className = "edit-btn";
        editBtn.textContent = "Edit";

        const deleteBtn = document.createElement("button");
        deleteBtn.type = "button";
        deleteBtn.dataset.action = "delete";
        deleteBtn.dataset.id = expense.id;
        deleteBtn.className = "delete-btn";
        deleteBtn.textContent = "Delete";

        actions.appendChild(editBtn);
        actions.appendChild(deleteBtn);
        right.appendChild(amount);
        right.appendChild(actions);

        item.appendChild(info);
        item.appendChild(right);
        fragment.appendChild(item);
    });

    elements.expenseList.replaceChildren(fragment);
    updateBalance();
}

function applyFilters(expenses) {
    return expenses.filter(expense => {
        if (state.filters.search && !expense.title.toLowerCase().includes(state.filters.search)) {
            return false;
        }
        if (state.filters.category) {
            const category = expense.category ? expense.category.toLowerCase() : "";
            if (!category.includes(state.filters.category)) {
                return false;
            }
        }
        if (state.filters.start && expense.date < state.filters.start) {
            return false;
        }
        if (state.filters.end && expense.date > state.filters.end) {
            return false;
        }
        return true;
    });
}

function calculateTotalExpenses() {
    return state.expenses.reduce((sum, expense) => sum + (Number(expense.amount) || 0), 0);
}

function updateBalance() {
    const total = calculateTotalExpenses();
    const remaining = state.salary - total;
    const formatted = formatAmount(remaining);
    elements.balanceValue.textContent = formatted;
}

function showToast(message) {
    elements.toast.textContent = message;
    elements.toast.classList.add("show");
    if (toastTimer) {
        clearTimeout(toastTimer);
    }
    toastTimer = setTimeout(() => elements.toast.classList.remove("show"), 2600);
}

async function exportBackup() {
    const payload = {
        version: 1,
        exportedAt: new Date().toISOString(),
        settings: { salary: state.salary, currency: state.currency },
        expenses: state.expenses
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `money-tracker-backup-${Date.now()}.json`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
    showToast("Backup exported.");
}

async function importBackup(event) {
    const file = event.target.files?.[0];
    if (!file) {
        return;
    }
    try {
        const content = await file.text();
        const parsed = JSON.parse(content);
        if (!parsed || !Array.isArray(parsed.expenses)) {
            throw new Error("Invalid backup file");
        }
        const sanitizedExpenses = parsed.expenses.map(item => {
            const numericId = Number(item.id);
            return {
                id: Number.isFinite(numericId) ? numericId : undefined,
                title: String(item.title || "Untitled"),
                amount: Number(item.amount) || 0,
                category: item.category ? String(item.category) : "",
                date: item.date || new Date().toISOString().split("T")[0]
            };
        });
        await saveSettings({
            id: "config",
            salary: Number(parsed.settings?.salary) || 0,
            currency: parsed.settings?.currency || state.currency
        });
        await replaceAllExpenses(sanitizedExpenses);
        await loadSettings();
        await loadExpenses();
        showToast("Backup imported.");
    } catch (error) {
        console.error(error);
        showToast("Import failed.");
    } finally {
        event.target.value = "";
    }
}

function registerServiceWorker() {
    if ("serviceWorker" in navigator) {
        navigator.serviceWorker.register("sw.js").catch(console.error);
    }
}

init();
