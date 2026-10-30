(function () {
    "use strict";

    const STORAGE_KEY = "digitalNestBusinessV1UKDemo";
    const CUSTOMER_KEY = "digitalNestBusinessUKCustomer";

    function uid(prefix) {
        return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 9)}`;
    }

    function dateToString(date) {
        const y = date.getFullYear();
        const m = String(date.getMonth() + 1).padStart(2, "0");
        const d = String(date.getDate()).padStart(2, "0");
        return `${y}-${m}-${d}`;
    }

    function offsetDate(days) {
        const date = new Date();
        date.setHours(12, 0, 0, 0);
        date.setDate(date.getDate() + days);
        return dateToString(date);
    }

    function minutesToTime(minutes) {
        const h = Math.floor(minutes / 60);
        const m = minutes % 60;
        return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
    }

    function timeToMinutes(time) {
        if (!time) return 0;
        const parts = String(time).slice(0, 5).split(":").map(Number);
        return parts[0] * 60 + parts[1];
    }

    function defaultHours(start, end, workDays) {
        return Array.from({ length: 7 }, (_, dayOfWeek) => ({
            dayOfWeek,
            isWorking: workDays.includes(dayOfWeek),
            startTime: start,
            endTime: end
        }));
    }

    function seedState() {
        const services = [
            { id: "svc_gel", name: "Gel polish", description: "Long-lasting gel polish for natural nails", duration: 60, price: 32, icon: "✨", active: true, order: 1 },
            { id: "svc_mani", name: "Manicure", description: "Classic manicure and nail care", duration: 45, price: 25, icon: "💅", active: true, order: 2 },
            { id: "svc_pedi", name: "Pedicure", description: "Complete foot care", duration: 60, price: 38, icon: "🌿", active: true, order: 3 },
            { id: "svc_lashes", name: "Lash extensions", description: "Eyelash extensions", duration: 120, price: 60, icon: "👁️", active: true, order: 4 },
            { id: "svc_brows", name: "Brow shaping", description: "Eyebrow shaping and styling", duration: 30, price: 18, icon: "🤎", active: true, order: 5 }
        ];

        const employees = [
            {
                id: "emp_ana",
                firstName: "Emily",
                lastName: "Parker",
                displayName: "Emily Parker",
                phone: "",
                email: "",
                color: "#7d4b67",
                status: "active",
                visibleInBooking: true,
                order: 1,
                workingHours: defaultHours("09:00", "17:00", [1, 2, 3, 4, 5]),
                timeOff: [],
                services: [
                    { serviceId: "svc_gel", enabled: true, customPrice: null, customDuration: null },
                    { serviceId: "svc_mani", enabled: true, customPrice: null, customDuration: null },
                    { serviceId: "svc_pedi", enabled: true, customPrice: null, customDuration: null },
                    { serviceId: "svc_lashes", enabled: false, customPrice: null, customDuration: null },
                    { serviceId: "svc_brows", enabled: false, customPrice: null, customDuration: null }
                ]
            },
            {
                id: "emp_marija",
                firstName: "Sophie",
                lastName: "Bennett",
                displayName: "Sophie Bennett",
                phone: "",
                email: "",
                color: "#9a6f4f",
                status: "active",
                visibleInBooking: true,
                order: 2,
                workingHours: defaultHours("12:00", "20:00", [1, 2, 3, 4, 5, 6]),
                timeOff: [],
                services: [
                    { serviceId: "svc_gel", enabled: true, customPrice: 36, customDuration: 75 },
                    { serviceId: "svc_mani", enabled: false, customPrice: null, customDuration: null },
                    { serviceId: "svc_pedi", enabled: false, customPrice: null, customDuration: null },
                    { serviceId: "svc_lashes", enabled: true, customPrice: null, customDuration: null },
                    { serviceId: "svc_brows", enabled: false, customPrice: null, customDuration: null }
                ]
            },
            {
                id: "emp_jelena",
                firstName: "Olivia",
                lastName: "Hughes",
                displayName: "Olivia Hughes",
                phone: "",
                email: "",
                color: "#516d72",
                status: "active",
                visibleInBooking: true,
                order: 3,
                workingHours: defaultHours("10:00", "18:00", [2, 3, 4, 5, 6]),
                timeOff: [],
                services: [
                    { serviceId: "svc_gel", enabled: false, customPrice: null, customDuration: null },
                    { serviceId: "svc_mani", enabled: false, customPrice: null, customDuration: null },
                    { serviceId: "svc_pedi", enabled: false, customPrice: null, customDuration: null },
                    { serviceId: "svc_lashes", enabled: true, customPrice: 55, customDuration: 105 },
                    { serviceId: "svc_brows", enabled: true, customPrice: null, customDuration: null }
                ]
            }
        ];

        const clients = [
            { id: "cl_ana", fullName: "Emma Wilson", phone: "07700900101", email: "", marketingOptIn: true, createdAt: `${offsetDate(-120)}T10:00:00` },
            { id: "cl_milica", fullName: "Charlotte Evans", phone: "07700900102", email: "", marketingOptIn: true, createdAt: `${offsetDate(-90)}T11:00:00` },
            { id: "cl_sara", fullName: "Amelia Taylor", phone: "07700900103", email: "", marketingOptIn: true, createdAt: `${offsetDate(-45)}T12:00:00` }
        ];

        const appointments = [
            { id: "apt_demo_1", clientId: "cl_ana", serviceId: "svc_gel", employeeId: "emp_ana", date: offsetDate(-40), startTime: "10:00", endTime: "11:00", duration: 60, price: 32, status: "completed", createdAt: `${offsetDate(-45)}T10:00:00` },
            { id: "apt_demo_2", clientId: "cl_milica", serviceId: "svc_lashes", employeeId: "emp_marija", date: offsetDate(-8), startTime: "13:00", endTime: "15:00", duration: 120, price: 60, status: "completed", createdAt: `${offsetDate(-15)}T10:00:00` },
            { id: "apt_demo_3", clientId: "cl_sara", serviceId: "svc_brows", employeeId: "emp_jelena", date: offsetDate(-2), startTime: "12:00", endTime: "12:30", duration: 30, price: 18, status: "completed", createdAt: `${offsetDate(-10)}T10:00:00` }
        ];

        // Rolling showcase schedule: two illustrative bookings on each of the next 365 dates.
        // Deterministic rotation keeps screenshots consistent and avoids random collisions.
        const demoNames = ["Grace Collins", "Isla Mitchell", "Lily Roberts", "Mia Thompson", "Ella Turner", "Freya Walker", "Hannah Green", "Ruby Clark", "Daisy Morgan", "Chloe Harris", "Phoebe Wright", "Lucy King", "Alice Scott", "Evie Adams", "Georgia Hill", "Jessica White", "Holly Lewis", "Poppy Young", "Harriet Hall", "Zoe Baker"];
        const demoAssignments = [
            { employeeId: "emp_ana", serviceId: "svc_mani", startTime: "10:00", duration: 45, price: 25 },
            { employeeId: "emp_marija", serviceId: "svc_gel", startTime: "13:00", duration: 75, price: 36 },
            { employeeId: "emp_jelena", serviceId: "svc_brows", startTime: "11:00", duration: 30, price: 18 },
            { employeeId: "emp_ana", serviceId: "svc_pedi", startTime: "14:00", duration: 60, price: 38 },
            { employeeId: "emp_marija", serviceId: "svc_lashes", startTime: "15:00", duration: 120, price: 60 },
            { employeeId: "emp_jelena", serviceId: "svc_lashes", startTime: "12:00", duration: 105, price: 55 }
        ];
        for (let day = 0; day < 365; day++) {
            const date = offsetDate(day);
            for (let position = 0; position < 2; position++) {
                const ordinal = day * 2 + position;
                const personId = `cl_showcase_${ordinal}`;
                clients.push({ id: personId, fullName: `${demoNames[(day * 3 + position * 7) % demoNames.length].split(" ")[0]} ${["Smith","Jones","Davies","Taylor","Brown","Evans","Wilson","Thomas","Roberts","Harris","Morris","Clark","Walker","Cooper","Bailey","Parker","Wright","Collins","Allen","Reed","Wood","Johnson","Lewis","King","Bell","Scott","Adams","Bennett","Turner"][ordinal % 29]}`, phone: "", email: "", marketingOptIn: false, createdAt: `${offsetDate(-5)}T09:00:00` });
                const task = demoAssignments[(day * 2 + position * 3) % demoAssignments.length];
                appointments.push({ id: `apt_showcase_${ordinal}`, clientId: personId, serviceId: task.serviceId,
                    employeeId: task.employeeId, date, startTime: task.startTime,
                    endTime: minutesToTime(timeToMinutes(task.startTime) + task.duration),
                    duration: task.duration, price: task.price, status: "confirmed",
                    createdAt: `${offsetDate(-5)}T09:00:00` });
            }
        }

        // Finance showcase: an evergreen 12-month salon history.
        // Generated locally; never sent to an external service. Each booking has
        // a unique client and appointment ID so existing SOL charts can aggregate it.
        const financeNames = ["Emily Foster", "Sophie Cooper", "Olivia Ward", "Amelia Brooks", "Grace Reed", "Isla Phillips", "Ella Richardson", "Lucy Turner", "Hannah Morris", "Ruby Bell", "Chloe James", "Freya Wood", "Poppy Watson", "Daisy Bailey", "Jessica Carter", "Harriet Price", "Mia Russell", "Alice Jenkins", "Phoebe Gray", "Zoe Campbell"];
        const financeSurnames = ["Smith","Jones","Williams","Brown","Taylor","Davies","Wilson","Evans","Thomas","Roberts","Johnson","Lewis","Walker","Robinson","Wood","Thompson","White","Watson","Jackson","Wright","Green","Harris","Cooper","King","Lee","Martin","Clarke","James","Morgan","Hughes","Edwards","Hill","Moore","Clark","Harrison","Scott","Young","Morris","Hall","Ward","Turner","Carter","Phillips","Mitchell","Patel","Adams","Campbell","Anderson","Allen","Cook","Bailey","Parker","Miller","Davis","Murphy","Price","Bell","Bennett","Richardson","Cox","Howard","Brooks","Gray","Stewart","Foster","Powell","Russell","Dixon","Jenkins","Perry","Butler","Hamilton","Graham","Fisher","Simpson","Collins","Ellis","Murray","Reed","Marshall","Freeman","Harvey","Gibson","Kennedy","West","Hunt","Holmes","Palmer","Mason","Burns","Stone","Fox","Wells","Cole","Grant","Woods","Barker","Lloyd","Knight","Rose","Dunn","Webb","Hart","Lane","Fletcher","Burton","Porter","Austin","Walsh","Holland","Hawkins","Pearson","Black","Payne","Bishop","Sharp","Lawrence","Griffin","Horton","Barrett","Owen","Pearce","Frost","Chapman","Cross","Briggs","May","Nash","Miles","Watts","Bates","Potter","Khan","Ahmed","Ali","Begum","Singh","Kaur","Hussain","Shah","Malik"];
        const financeShifts = [
            { employeeId: "emp_ana", serviceId: "svc_gel", startTime: "09:00", duration: 60, price: 32 },
            { employeeId: "emp_marija", serviceId: "svc_lashes", startTime: "13:00", duration: 120, price: 60 },
            { employeeId: "emp_jelena", serviceId: "svc_brows", startTime: "11:00", duration: 30, price: 18 },
            { employeeId: "emp_ana", serviceId: "svc_pedi", startTime: "12:00", duration: 60, price: 38 },
            { employeeId: "emp_marija", serviceId: "svc_gel", startTime: "15:00", duration: 75, price: 36 },
            { employeeId: "emp_jelena", serviceId: "svc_lashes", startTime: "14:00", duration: 105, price: 55 },
            { employeeId: "emp_ana", serviceId: "svc_mani", startTime: "14:00", duration: 45, price: 25 }
        ];
        // Includes today so daily dashboard totals are useful, and 400 previous
        // days so comparisons and annual/monthly period switching have data.
        for (let daysAgo = 0; daysAgo <= 400; daysAgo++) {
            const bookingsToday = daysAgo === 0 ? 2 : (daysAgo % 7 === 0 ? 2 : 3 + (daysAgo % 3));
            for (let position = 0; position < bookingsToday; position++) {
                const ordinal = daysAgo * 5 + position;
                const task = financeShifts[(daysAgo * 3 + position * 2) % financeShifts.length];
                const date = offsetDate(-daysAgo);
                const clientId = `cl_finance_${ordinal}`;
                clients.push({ id: clientId, fullName: `${financeNames[ordinal % financeNames.length].split(" ")[0]} ${financeSurnames[(Math.floor(ordinal / financeNames.length) * 17 + ordinal % financeNames.length * 7) % financeSurnames.length]}`, phone: "", email: "", marketingOptIn: false, createdAt: `${date}T08:00:00` });
                // Occasional no-shows/cancellations make attendance statistics credible.
                const status = daysAgo !== 0 && ordinal % 19 === 0 ? "cancelled" : daysAgo !== 0 && ordinal % 23 === 0 ? "no_show" : "completed";
                appointments.push({ id: `apt_finance_${ordinal}`, clientId, serviceId: task.serviceId,
                    employeeId: task.employeeId, date, startTime: task.startTime,
                    endTime: minutesToTime(timeToMinutes(task.startTime) + task.duration),
                    duration: task.duration, price: task.price, status,
                    createdAt: `${date}T08:00:00` });
            }
        }

        return {
            version: 3,
            business: {
                id: "biz_maison",
                name: "Maison Beauty Studio",
                slug: "maison-beauty-studio",
                timezone: "Europe/London",
                currency: "GBP",
                slotInterval: 30,
                minimumBookingNotice: 60,
                daysAvailableInAdvance: 60,
                closedDays: [0]
            },
            services,
            employees,
            clients,
            appointments,
            notifications: [
                { id: "not_demo", clientId: "cl_ana", title: "Welcome", body: "Your salon notifications will appear here.", createdAt: new Date().toISOString(), read: false, type: "info" }
            ],
            businessClosedDates: []
        };
    }

    function load() {
        const raw = localStorage.getItem(STORAGE_KEY);
        if (!raw) {
            const state = seedState();
            save(state);
            return state;
        }
        try {
            const state = JSON.parse(raw);
            if (state.version !== 3) throw new Error("Regenerate finance demo history");
            return state;
        } catch (error) {
            const state = seedState();
            save(state);
            return state;
        }
    }

    function save(state) {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    }

    function resetDemo() {
        const state = seedState();
        save(state);
        localStorage.removeItem(CUSTOMER_KEY);
        return state;
    }

    function getCustomerIdentity() {
        try {
            return JSON.parse(localStorage.getItem(CUSTOMER_KEY) || "null");
        } catch (_) {
            return null;
        }
    }

    function setCustomerIdentity(client) {
        const value = { id: client.id, phone: client.phone, fullName: client.fullName };
        localStorage.setItem(CUSTOMER_KEY, JSON.stringify(value));
        return value;
    }

    function getService(state, id) {
        return state.services.find((item) => item.id === id);
    }

    function getEmployee(state, id) {
        return state.employees.find((item) => item.id === id);
    }

    function getClient(state, id) {
        return state.clients.find((item) => item.id === id);
    }

    function getEmployeeService(employee, serviceId) {
        return employee.services.find((item) => item.serviceId === serviceId && item.enabled);
    }

    function effectiveService(state, employeeId, serviceId) {
        const service = getService(state, serviceId);
        const employee = getEmployee(state, employeeId);
        if (!service || !employee) return null;
        const link = getEmployeeService(employee, serviceId);
        if (!link) return null;
        return {
            ...service,
            duration: Number(link.customDuration || service.duration),
            price: Number(link.customPrice ?? service.price)
        };
    }

    function eligibleEmployees(state, serviceId) {
        return state.employees
            .filter((employee) => employee.status === "active" && employee.visibleInBooking !== false && getEmployeeService(employee, serviceId))
            .sort((a, b) => (a.order || 999) - (b.order || 999));
    }

    function isEmployeeOff(employee, dateString) {
        return (employee.timeOff || []).some((period) => dateString >= period.startDate && dateString <= period.endDate);
    }

    function getWorkingHours(employee, dateString) {
        const date = new Date(`${dateString}T12:00:00`);
        const day = date.getDay();
        return (employee.workingHours || []).find((item) => item.dayOfWeek === day) || null;
    }

    function isBusinessClosed(state, dateString) {
        if (state.businessClosedDates.includes(dateString)) return true;
        const day = new Date(`${dateString}T12:00:00`).getDay();
        return state.business.closedDays.includes(day);
    }

    function overlaps(startMinutes, endMinutes, appointment) {
        if (["cancelled"].includes(appointment.status)) return false;
        const existingStart = timeToMinutes(appointment.startTime);
        const existingEnd = timeToMinutes(appointment.endTime);
        return startMinutes < existingEnd && endMinutes > existingStart;
    }

    function employeeAvailable(state, employee, serviceId, dateString, startTime) {
        if (!employee || employee.status !== "active" || isBusinessClosed(state, dateString) || isEmployeeOff(employee, dateString)) return null;
        const link = getEmployeeService(employee, serviceId);
        if (!link) return null;
        const hours = getWorkingHours(employee, dateString);
        if (!hours || !hours.isWorking) return null;
        const service = effectiveService(state, employee.id, serviceId);
        const start = timeToMinutes(startTime);
        const end = start + service.duration;
        if (start < timeToMinutes(hours.startTime) || end > timeToMinutes(hours.endTime)) return null;

        const appointmentDateTime = new Date(`${dateString}T${startTime}:00`);
        const minNotice = Number(state.business.minimumBookingNotice || 0) * 60000;
        if (appointmentDateTime.getTime() < Date.now() + minNotice) return null;

        const busy = state.appointments.some((appointment) => appointment.employeeId === employee.id && appointment.date === dateString && overlaps(start, end, appointment));
        if (busy) return null;
        return { employee, service, startTime, endTime: minutesToTime(end) };
    }

    function availability(state, serviceId, employeeChoice, dateString) {
        if (!serviceId || !dateString || isBusinessClosed(state, dateString)) return [];
        let employees = eligibleEmployees(state, serviceId);
        if (employeeChoice && employeeChoice !== "any") {
            employees = employees.filter((employee) => employee.id === employeeChoice);
        }
        if (!employees.length) return [];

        let earliest = 24 * 60;
        let latest = 0;
        employees.forEach((employee) => {
            const hours = getWorkingHours(employee, dateString);
            if (hours && hours.isWorking && !isEmployeeOff(employee, dateString)) {
                earliest = Math.min(earliest, timeToMinutes(hours.startTime));
                latest = Math.max(latest, timeToMinutes(hours.endTime));
            }
        });
        if (latest <= earliest) return [];

        const slots = [];
        const interval = Number(state.business.slotInterval || 30);
        for (let start = earliest; start < latest; start += interval) {
            const startTime = minutesToTime(start);
            const candidates = employees
                .map((employee) => employeeAvailable(state, employee, serviceId, dateString, startTime))
                .filter(Boolean);
            if (candidates.length) {
                slots.push({ startTime, candidates });
            }
        }
        return slots;
    }

    function chooseCandidate(state, candidates, dateString) {
        return [...candidates].sort((a, b) => {
            const countA = state.appointments.filter((item) => item.employeeId === a.employee.id && item.date === dateString && item.status !== "cancelled").length;
            const countB = state.appointments.filter((item) => item.employeeId === b.employee.id && item.date === dateString && item.status !== "cancelled").length;
            if (countA !== countB) return countA - countB;
            return (a.employee.order || 999) - (b.employee.order || 999);
        })[0];
    }

    function findOrCreateClient(state, details) {
        const normalizedPhone = String(details.phone || "").replace(/\s+/g, "");
        let client = state.clients.find((item) => item.phone.replace(/\s+/g, "") === normalizedPhone);
        if (client) {
            client.fullName = details.fullName || client.fullName;
            client.email = details.email || client.email;
            if (typeof details.marketingOptIn === "boolean") client.marketingOptIn = details.marketingOptIn;
            return client;
        }
        client = {
            id: uid("cl"),
            fullName: details.fullName,
            phone: details.phone,
            email: details.email || "",
            marketingOptIn: Boolean(details.marketingOptIn),
            createdAt: new Date().toISOString()
        };
        state.clients.push(client);
        return client;
    }

    function createAppointment(state, payload) {
        const slots = availability(state, payload.serviceId, payload.employeeChoice, payload.date);
        const slot = slots.find((item) => item.startTime === payload.startTime);
        if (!slot) throw new Error("The selected slot is no longer available.");
        const candidate = payload.employeeChoice === "any"
            ? chooseCandidate(state, slot.candidates, payload.date)
            : slot.candidates.find((item) => item.employee.id === payload.employeeChoice);
        if (!candidate) throw new Error("The selected staff member is no longer available.");

        const client = findOrCreateClient(state, payload.client);
        const appointment = {
            id: uid("apt"),
            clientId: client.id,
            serviceId: payload.serviceId,
            employeeId: candidate.employee.id,
            date: payload.date,
            startTime: payload.startTime,
            endTime: candidate.endTime,
            duration: candidate.service.duration,
            price: candidate.service.price,
            status: "confirmed",
            createdAt: new Date().toISOString()
        };
        state.appointments.push(appointment);
        save(state);
        setCustomerIdentity(client);
        return { appointment, client, employee: candidate.employee, service: candidate.service };
    }

    function saveEmployee(state, employeeData) {
        let employee = employeeData.id ? getEmployee(state, employeeData.id) : null;
        if (!employee) {
            employee = {
                id: uid("emp"),
                firstName: "",
                lastName: "",
                displayName: "",
                phone: "",
                email: "",
                color: "#6d5a75",
                status: "active",
                visibleInBooking: true,
                order: state.employees.length + 1,
                workingHours: defaultHours("09:00", "17:00", [1, 2, 3, 4, 5]),
                timeOff: [],
                services: state.services.map((service) => ({ serviceId: service.id, enabled: false, customPrice: null, customDuration: null }))
            };
            state.employees.push(employee);
        }
        Object.assign(employee, employeeData, { id: employee.id });
        save(state);
        return employee;
    }

    function setEmployeeStatus(state, employeeId, status) {
        const employee = getEmployee(state, employeeId);
        if (!employee) return false;
        employee.status = status;
        save(state);
        return true;
    }

    function saveService(state, serviceData) {
        let service = serviceData.id ? getService(state, serviceData.id) : null;
        if (!service) {
            service = { id: uid("svc"), active: true, order: state.services.length + 1 };
            state.services.push(service);
            state.employees.forEach((employee) => employee.services.push({ serviceId: service.id, enabled: false, customPrice: null, customDuration: null }));
        }
        Object.assign(service, serviceData, { id: service.id });
        save(state);
        return service;
    }

    function updateAppointmentStatus(state, appointmentId, status) {
        const appointment = state.appointments.find((item) => item.id === appointmentId);
        if (!appointment) return false;
        appointment.status = status;
        appointment.updatedAt = new Date().toISOString();
        save(state);
        return true;
    }

    function addNotification(state, targetClientIds, payload) {
        const created = [];
        targetClientIds.forEach((clientId) => {
            const notification = {
                id: uid("not"),
                clientId,
                title: payload.title,
                body: payload.body,
                type: payload.type || "promotion",
                createdAt: new Date().toISOString(),
                read: false
            };
            state.notifications.unshift(notification);
            created.push(notification);
        });
        save(state);
        return created;
    }

    function clientHistory(state, clientId) {
        return state.appointments
            .filter((item) => item.clientId === clientId)
            .sort((a, b) => `${b.date}${b.startTime}`.localeCompare(`${a.date}${a.startTime}`));
    }

    function lastCompletedVisit(state, clientId) {
        const history = clientHistory(state, clientId).filter((item) => item.status === "completed");
        return history[0] || null;
    }

    function inactiveClients(state, days) {
        const threshold = new Date();
        threshold.setHours(0, 0, 0, 0);
        threshold.setDate(threshold.getDate() - days);
        return state.clients.filter((client) => {
            const last = lastCompletedVisit(state, client.id);
            if (!last) return false;
            return new Date(`${last.date}T12:00:00`) < threshold;
        });
    }

    window.DNBStore = {
        load,
        save,
        resetDemo,
        dateToString,
        offsetDate,
        timeToMinutes,
        minutesToTime,
        getCustomerIdentity,
        setCustomerIdentity,
        getService,
        getEmployee,
        getClient,
        effectiveService,
        eligibleEmployees,
        availability,
        createAppointment,
        saveEmployee,
        setEmployeeStatus,
        saveService,
        updateAppointmentStatus,
        addNotification,
        clientHistory,
        lastCompletedVisit,
        inactiveClients
    };
})();
