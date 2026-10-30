/* ========================================
   LOCAL DEMO DATABASE
   No Supabase connection is used here.
   All demo data stays in this browser.
========================================= */

const DEMO_DATABASE_KEY =
    "lunaBookingDemoLocalDatabaseEN1";

function demoDateString(date) {
    const year = date.getFullYear();
    const month = String(date.getMonth() + 1).padStart(2, "0");
    const day = String(date.getDate()).padStart(2, "0");

    return `${year}-${month}-${day}`;
}

function addDemoDays(date, numberOfDays) {
    const copy = new Date(date);
    copy.setDate(copy.getDate() + numberOfDays);
    return copy;
}

function createDemoId(prefix) {
    if (window.crypto?.randomUUID) {
        return `${prefix}-${window.crypto.randomUUID()}`;
    }

    return `${prefix}-${Date.now()}-${Math.random()
        .toString(16)
        .slice(2)}`;
}

function createDemoSeedData() {
    const today = new Date();
    today.setHours(12, 0, 0, 0);

    const todayString = demoDateString(today);
    const tomorrowString = demoDateString(
        addDemoDays(today, 1)
    );
    const blockedString = demoDateString(
        addDemoDays(today, 7)
    );

    const createdAt = new Date().toISOString();

    return {
        services: [
            {
                id: "service-classic",
                name: "Classic manicure",
                description: "Nail shaping and care",
                duration_minutes: 45,
                price: 25,
                icon: "✨",
                display_order: 1,
                active: true
            },
            {
                id: "service-gel",
                name: "Gel polish",
                description: "Long-lasting shine and a polished finish",
                duration_minutes: 60,
                price: 35,
                icon: "💅",
                display_order: 2,
                active: true
            },
            {
                id: "service-removal",
                name: "Gel removal",
                description: "Safe gel removal",
                duration_minutes: 30,
                price: 15,
                icon: "◌",
                display_order: 3,
                active: true
            },
            {
                id: "service-correction",
                name: "Gel infill",
                description: "Maintenance of an existing gel set",
                duration_minutes: 75,
                price: 45,
                icon: "✦",
                display_order: 4,
                active: true
            },
            {
                id: "service-pedicure",
                name: "Pedicure",
                description: "Complete foot and nail care",
                duration_minutes: 60,
                price: 40,
                icon: "♡",
                display_order: 5,
                active: true
            }
        ],

        salon_settings: [
            {
                id: 1,
                opening_time: "09:00:00",
                closing_time: "18:00:00",
                slot_interval: 30,
                buffer_minutes: 0,
                minimum_booking_notice: 0,
                days_available_in_advance: 60,
                closed_days: [0],
                timezone: "Europe/London"
            }
        ],

        blocked_dates: [
            {
                id: createDemoId("blocked"),
                blocked_date: blockedString,
                created_at: createdAt
            }
        ],

        appointments: [
            {
                id: createDemoId("appointment"),
                service_id: "service-classic",
                service_name: "Classic manicure",
                duration_minutes: 45,
                price: 25,
                appointment_date: todayString,
                appointment_time: "11:00:00",
                customer_name: "Emma Taylor",
                customer_phone: "07123456789",
                customer_email: "",
                customer_note: "Demo appointment",
                customer_token: createDemoId("token"),
                status: "confirmed",
                source: "demo",
                created_at: createdAt,
                updated_at: createdAt
            },
            {
                id: createDemoId("appointment"),
                service_id: "service-gel",
                service_name: "Gel polish",
                duration_minutes: 60,
                price: 35,
                appointment_date: todayString,
                appointment_time: "13:00:00",
                customer_name: "Sophie Brown",
                customer_phone: "07234567890",
                customer_email: "",
                customer_note: "",
                customer_token: createDemoId("token"),
                status: "confirmed",
                source: "demo",
                created_at: createdAt,
                updated_at: createdAt
            },
            {
                id: createDemoId("appointment"),
                service_id: "service-pedicure",
                service_name: "Pedicure",
                duration_minutes: 60,
                price: 40,
                appointment_date: tomorrowString,
                appointment_time: "10:00:00",
                customer_name: "Olivia Wilson",
                customer_phone: "07345678901",
                customer_email: "",
                customer_note: "",
                customer_token: createDemoId("token"),
                status: "confirmed",
                source: "demo",
                created_at: createdAt,
                updated_at: createdAt
            }
        ]
    };
}

function loadDemoDatabase() {
    const saved = localStorage.getItem(
        DEMO_DATABASE_KEY
    );

    if (saved) {
        try {
            return JSON.parse(saved);
        } catch (error) {
            console.warn(
                "Demo data was reset because it could not be loaded.",
                error
            );
        }
    }

    const seed = createDemoSeedData();
    localStorage.setItem(
        DEMO_DATABASE_KEY,
        JSON.stringify(seed)
    );

    return seed;
}

function saveDemoDatabase(data) {
    localStorage.setItem(
        DEMO_DATABASE_KEY,
        JSON.stringify(data)
    );
}

function resetDemoDatabase() {
    const seed = createDemoSeedData();
    saveDemoDatabase(seed);
    return seed;
}

class DemoQueryBuilder {
    constructor(tableName) {
        this.tableName = tableName;
        this.filters = [];
        this.orders = [];
        this.mode = "many";
        this.action = "select";
        this.payload = null;
    }

    select() {
        this.action = "select";
        return this;
    }

    eq(column, value) {
        this.filters.push({ column, value });
        return this;
    }

    order(column, options = {}) {
        this.orders.push({
            column,
            ascending:
                options.ascending !== false
        });
        return this;
    }

    single() {
        this.mode = "single";
        return this;
    }

    maybeSingle() {
        this.mode = "maybeSingle";
        return this;
    }

    delete() {
        this.action = "delete";
        return this;
    }

    insert(payload) {
        this.action = "insert";
        this.payload = payload;
        return this.execute();
    }

    update(payload) {
        this.action = "update";
        this.payload = payload;
        return this;
    }

    matches(row) {
        return this.filters.every(
            ({ column, value }) =>
                row[column] === value
        );
    }

    async execute() {
        const data = loadDemoDatabase();
        const table = data[this.tableName];

        if (!Array.isArray(table)) {
            return {
                data: null,
                error: {
                    message: `Unknown demo table: ${this.tableName}`
                }
            };
        }

        if (this.action === "select") {
            let rows = table.filter(
                (row) => this.matches(row)
            );

            if (this.orders.length > 0) {
                rows.sort((a, b) => {
                    for (const order of this.orders) {
                        const left = a[order.column];
                        const right = b[order.column];

                        if (left === right) {
                            continue;
                        }

                        const result =
                            left > right ? 1 : -1;

                        return order.ascending
                            ? result
                            : -result;
                    }

                    return 0;
                });
            }

            if (this.mode === "single") {
                if (rows.length !== 1) {
                    return {
                        data: null,
                        error: {
                            message:
                                "Demo record was not found."
                        }
                    };
                }

                return {
                    data: { ...rows[0] },
                    error: null
                };
            }

            if (this.mode === "maybeSingle") {
                return {
                    data:
                        rows.length > 0
                            ? { ...rows[0] }
                            : null,
                    error: null
                };
            }

            return {
                data: rows.map((row) => ({ ...row })),
                error: null
            };
        }

        if (this.action === "insert") {
            const payloadItems = Array.isArray(
                this.payload
            )
                ? this.payload
                : [this.payload];

            const inserted = payloadItems.map(
                (item) => {
                    const now =
                        new Date().toISOString();

                    if (
                        this.tableName ===
                        "blocked_dates"
                    ) {
                        return {
                            id:
                                item.id ||
                                createDemoId(
                                    "blocked"
                                ),
                            blocked_date:
                                item.blocked_date,
                            created_at:
                                item.created_at || now
                        };
                    }

                    return {
                        ...item,
                        id:
                            item.id ||
                            createDemoId("row"),
                        created_at:
                            item.created_at || now
                    };
                }
            );

            data[this.tableName].push(
                ...inserted
            );
            saveDemoDatabase(data);

            return {
                data: inserted,
                error: null
            };
        }

        if (this.action === "update") {
            let updatedCount = 0;

            data[this.tableName] = table.map(
                (row) => {
                    if (!this.matches(row)) {
                        return row;
                    }

                    updatedCount += 1;
                    return {
                        ...row,
                        ...this.payload
                    };
                }
            );

            saveDemoDatabase(data);

            return {
                data: updatedCount,
                error: null
            };
        }

        if (this.action === "delete") {
            const remaining = table.filter(
                (row) => !this.matches(row)
            );

            data[this.tableName] = remaining;
            saveDemoDatabase(data);

            return {
                data: null,
                error: null
            };
        }

        return {
            data: null,
            error: {
                message: "Unknown demo operation."
            }
        };
    }

    then(resolve, reject) {
        return this.execute().then(
            resolve,
            reject
        );
    }
}

function getServiceById(data, serviceId) {
    return data.services.find(
        (service) =>
            service.id === serviceId &&
            service.active
    );
}

function appointmentsOverlap(
    firstStart,
    firstDuration,
    secondStart,
    secondDuration
) {
    function toMinutes(time) {
        const [hours, minutes] =
            time.split(":").map(Number);
        return hours * 60 + minutes;
    }

    const firstStartMinutes =
        toMinutes(firstStart);
    const secondStartMinutes =
        toMinutes(secondStart);

    return (
        firstStartMinutes <
            secondStartMinutes +
                secondDuration &&
        firstStartMinutes + firstDuration >
            secondStartMinutes
    );
}

const database = {
    from(tableName) {
        return new DemoQueryBuilder(
            tableName
        );
    },

    async rpc(functionName, params = {}) {
        const data = loadDemoDatabase();

        if (functionName === "get_busy_slots") {
            const appointments =
                data.appointments
                    .filter(
                        (appointment) =>
                            appointment.appointment_date ===
                                params.p_date &&
                            appointment.status !==
                                "cancelled"
                    )
                    .map((appointment) => ({
                        appointment_time:
                            appointment.appointment_time,
                        duration_minutes:
                            appointment.duration_minutes
                    }));

            return {
                data: appointments,
                error: null
            };
        }

        if (functionName === "create_appointment") {
            const service = getServiceById(
                data,
                params.p_service_id
            );

            if (!service) {
                return {
                    data: null,
                    error: {
                        message:
                            "The selected service is unavailable."
                    }
                };
            }

            const settings =
                data.salon_settings[0];
            const bookingDate = new Date(
                `${params.p_appointment_date}T12:00:00`
            );

            if (
                settings.closed_days.includes(
                    bookingDate.getDay()
                ) ||
                data.blocked_dates.some(
                    (blockedDate) =>
                        blockedDate.blocked_date ===
                        params.p_appointment_date
                )
            ) {
                return {
                    data: null,
                    error: {
                        message:
                            "The salon is closed on the selected day."
                    }
                };
            }

            const conflict =
                data.appointments.some(
                    (appointment) =>
                        appointment.appointment_date ===
                            params.p_appointment_date &&
                        appointment.status !==
                            "cancelled" &&
                        appointmentsOverlap(
                            params.p_appointment_time,
                            service.duration_minutes,
                            appointment.appointment_time,
                            appointment.duration_minutes
                        )
                );

            if (conflict) {
                return {
                    data: null,
                    error: {
                        message:
                            "The selected time is no longer available."
                    }
                };
            }

            const appointmentId =
                createDemoId("appointment");
            const customerToken =
                createDemoId("token");
            const now =
                new Date().toISOString();

            data.appointments.push({
                id: appointmentId,
                service_id: service.id,
                service_name: service.name,
                duration_minutes:
                    service.duration_minutes,
                price: service.price,
                appointment_date:
                    params.p_appointment_date,
                appointment_time:
                    `${params.p_appointment_time.slice(
                        0,
                        5
                    )}:00`,
                customer_name:
                    params.p_customer_name,
                customer_phone:
                    params.p_customer_phone,
                customer_email:
                    params.p_customer_email || "",
                customer_note:
                    params.p_customer_note || "",
                customer_token: customerToken,
                status: "confirmed",
                source: "demo",
                created_at: now,
                updated_at: now
            });

            saveDemoDatabase(data);

            return {
                data: [
                    {
                        appointment_id:
                            appointmentId,
                        customer_token:
                            customerToken
                    }
                ],
                error: null
            };
        }

        if (
            functionName ===
            "cancel_appointment"
        ) {
            const appointment =
                data.appointments.find(
                    (item) =>
                        item.id ===
                            params.p_appointment_id &&
                        item.customer_token ===
                            params.p_customer_token
                );

            if (!appointment) {
                return {
                    data: null,
                    error: {
                        message:
                            "Demo appointment was not found."
                    }
                };
            }

            appointment.status = "cancelled";
            appointment.updated_at =
                new Date().toISOString();
            saveDemoDatabase(data);

            return {
                data: true,
                error: null
            };
        }

        if (
            functionName ===
            "get_customer_appointment_status"
        ) {
            const appointment =
                data.appointments.find(
                    (item) =>
                        item.id ===
                            params.p_appointment_id &&
                        item.customer_token ===
                            params.p_customer_token
                );

            return {
                data: appointment
                    ? [
                          {
                              appointment_status:
                                  appointment.status
                          }
                      ]
                    : [],
                error: null
            };
        }

        return {
            data: null,
            error: {
                message: `Unknown demo function: ${functionName}`
            }
        };
    },

    channel(name) {
        const channel = {
            name,
            storageHandler: null,
            callback: null,

            on(
                eventName,
                options,
                callback
            ) {
                this.callback = callback;
                return this;
            },

            subscribe() {
                this.storageHandler = (event) => {
                    if (
                        event.key ===
                            DEMO_DATABASE_KEY &&
                        typeof this.callback ===
                            "function"
                    ) {
                        this.callback();
                    }
                };

                window.addEventListener(
                    "storage",
                    this.storageHandler
                );

                return this;
            }
        };

        return channel;
    },

    async removeChannel(channel) {
        if (channel?.storageHandler) {
            window.removeEventListener(
                "storage",
                channel.storageHandler
            );
        }

        return { error: null };
    },

    auth: {
        async getSession() {
            return {
                data: { session: null },
                error: null
            };
        },

        async signInWithPassword() {
            return {
                data: {
                    session: {
                        user: {
                            email:
                                "demo@local"
                        }
                    }
                },
                error: null
            };
        },

        async signOut() {
            return { error: null };
        }
    },

    resetDemoData() {
        return resetDemoDatabase();
    }
};
