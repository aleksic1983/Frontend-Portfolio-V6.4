/* ========================================
   AUTH ELEMENTS
========================================= */

const adminLoginScreen =
    document.querySelector(
        "#admin-login-screen"
    );

const adminHeader =
    document.querySelector("#admin-header");

const adminMain =
    document.querySelector("#admin-main");

const adminLoginForm =
    document.querySelector(
        "#admin-login-form"
    );

const adminEmailInput =
    document.querySelector("#admin-email");

const adminPasswordInput =
    document.querySelector(
        "#admin-password"
    );

const loginMessage =
    document.querySelector("#login-message");

const adminLoginButton =
    document.querySelector(
        "#admin-login-button"
    );

const logoutButton =
    document.querySelector("#logout-button");

/* ========================================
   PAGE ELEMENTS
========================================= */

const selectedDayName =
    document.querySelector("#selected-day-name");

const selectedDateLabel =
    document.querySelector("#selected-date-label");

const previousDayButton =
    document.querySelector("#previous-day-button");

const nextDayButton =
    document.querySelector("#next-day-button");

const todayButton =
    document.querySelector("#today-button");

const adminDatePicker =
    document.querySelector("#admin-date-picker");

const dayAvailabilityCard =
    document.querySelector(
        "#day-availability-card"
    );

const dayAvailabilityTitle =
    document.querySelector(
        "#day-availability-title"
    );

const dayAvailabilityDescription =
    document.querySelector(
        "#day-availability-description"
    );

const dayAvailabilityMessage =
    document.querySelector(
        "#day-availability-message"
    );

const toggleDayBlockButton =
    document.querySelector(
        "#toggle-day-block-button"
    );


/* ========================================
   STATISTIC ELEMENTS
========================================= */

const appointmentsCount =
    document.querySelector("#appointments-count");

const completedCount =
    document.querySelector("#completed-count");

const dailyRevenue =
    document.querySelector("#daily-revenue");


/* ========================================
   APPOINTMENT ELEMENTS
========================================= */

const statusFilters =
    document.querySelector("#status-filters");

const appointmentsList =
    document.querySelector("#appointments-list");

const emptyState =
    document.querySelector("#empty-state");

/* ========================================
   CALENDAR VIEW ELEMENTS
========================================= */

const viewSwitcher =
    document.querySelector("#view-switcher");

const dayViewButton =
    document.querySelector("#day-view-button");

const monthViewButton =
    document.querySelector("#month-view-button");

const dailyView =
    document.querySelector("#daily-view");

const monthView =
    document.querySelector("#month-view");

const previousMonthButton =
    document.querySelector(
        "#previous-month-button"
    );

const nextMonthButton =
    document.querySelector(
        "#next-month-button"
    );

const selectedMonthLabel =
    document.querySelector(
        "#selected-month-label"
    );

const monthCalendar =
    document.querySelector("#month-calendar");


/* ========================================
   MANUAL BOOKING ELEMENTS
========================================= */

const openManualBookingButton =
    document.querySelector(
        "#open-manual-booking-button"
    );

const manualBookingModal =
    document.querySelector(
        "#manual-booking-modal"
    );

const closeModalButton =
    document.querySelector(
        "#close-modal-button"
    );

const manualBookingForm =
    document.querySelector(
        "#manual-booking-form"
    );

const manualServiceInput =
    document.querySelector("#manual-service");

const manualDateInput =
    document.querySelector("#manual-date");

const manualTimeInput =
    document.querySelector("#manual-time");

const manualCustomerNameInput =
    document.querySelector(
        "#manual-customer-name"
    );

const manualCustomerPhoneInput =
    document.querySelector(
        "#manual-customer-phone"
    );

const manualCustomerNoteInput =
    document.querySelector(
        "#manual-customer-note"
    );

const manualBookingMessage =
    document.querySelector(
        "#manual-booking-message"
    );


/* ========================================
   ADMIN STATE
========================================= */

let selectedAdminDate = new Date();
selectedAdminDate.setHours(12, 0, 0, 0);

let activeStatusFilter = "all";

let adminAppointments = [];

let appointmentsRealtimeChannel = null;

let activeDashboardView = "day";

let displayedMonth = new Date(
    selectedAdminDate.getFullYear(),
    selectedAdminDate.getMonth(),
    1
);

displayedMonth.setHours(12, 0, 0, 0);


/* ========================================
   DATE HELPERS
========================================= */

function getDateString(date) {
    const year = date.getFullYear();

    const month = String(
        date.getMonth() + 1
    ).padStart(2, "0");

    const day = String(
        date.getDate()
    ).padStart(2, "0");

    return `${year}-${month}-${day}`;
}

function createDateFromString(dateString) {
    return new Date(`${dateString}T12:00:00`);
}

function capitalizeFirstLetter(text) {
    return (
        text.charAt(0).toUpperCase() +
        text.slice(1)
    );
}

function getSelectedDayName(date) {
    const selectedDateString =
        getDateString(date);

    const today = new Date();
    today.setHours(12, 0, 0, 0);

    const tomorrow = new Date(today);
    tomorrow.setDate(tomorrow.getDate() + 1);

    const yesterday = new Date(today);
    yesterday.setDate(yesterday.getDate() - 1);

    if (
        selectedDateString ===
        getDateString(today)
    ) {
        return "Dayas";
    }

    if (
        selectedDateString ===
        getDateString(tomorrow)
    ) {
        return "Tomorrow";
    }

    if (
        selectedDateString ===
        getDateString(yesterday)
    ) {
        return "Yesterday";
    }

    const weekday =
        new Intl.DateTimeFormat(
            "en-GB",
            {
                weekday: "long"
            }
        ).format(date);

    return capitalizeFirstLetter(weekday);
}

function formatAdminDate(date) {
    return new Intl.DateTimeFormat(
        "en-GB",
        {
            day: "numeric",
            month: "long",
            year: "numeric"
        }
    ).format(date);
}


/* ========================================
   FORMAT HELPERS
========================================= */

function formatPrice(price) {
    return new Intl.NumberFormat("en-GB", {
        style: "currency",
        currency: "GBP",
        maximumFractionDigits: 0
    }).format(price);
}

function escapeHtml(value) {
    return String(value)
        .replaceAll("&", "&amp;")
        .replaceAll("<", "&lt;")
        .replaceAll(">", "&gt;")
        .replaceAll('"', "&quot;")
        .replaceAll("'", "&#039;");
}

function sanitizePhoneNumber(phoneNumber) {
    return phoneNumber.replace(/[^\d+]/g, "");
}


/* ========================================
   TIME HELPERS
========================================= */

function convertTimeToMinutes(time) {
    const [hours, minutes] =
        time.split(":").map(Number);

    return hours * 60 + minutes;
}

/* ========================================
   DEMO APPOINTMENTS
========================================= */

function mapDatabaseAppointment(
    appointment
) {
    return {
        id: appointment.id,

        serviceId:
            appointment.service_id,

        serviceName:
            appointment.service_name,

        duration:
            appointment.duration_minutes,

        price:
            appointment.price,

        date:
            appointment.appointment_date,

        time:
            appointment.appointment_time.slice(
                0,
                5
            ),

        customerName:
            appointment.customer_name,

        customerPhone:
            appointment.customer_phone,

        customerEmail:
            appointment.customer_email || "",

        customerNote:
            appointment.customer_note || "",

        status:
            appointment.status,

        source:
            appointment.source,

        createdAt:
            appointment.created_at
    };
}

function getSavedAppointments() {
    return adminAppointments;
}

async function loadAppointmentsFromDatabase() {
    const response = await database
        .from("appointments")
        .select(`
            id,
            service_id,
            service_name,
            duration_minutes,
            price,
            appointment_date,
            appointment_time,
            customer_name,
            customer_phone,
            customer_email,
            customer_note,
            status,
            source,
            created_at
        `)
        .order("appointment_date")
        .order("appointment_time");

    if (response.error) {
        adminAppointments = [];

        return false;
    }

    adminAppointments =
        response.data.map(
            mapDatabaseAppointment
        );

    return true;
}

/* ========================================
   STATUS SETTINGS
========================================= */

function getStatusLabel(status) {
    const statusLabels = {
        confirmed: "Booked",
        completed: "Completed",
        cancelled: "Cancelled"
    };

    return statusLabels[status] || status;
}


/* ========================================
   DATE DISPLAY
========================================= */

function updateDateDisplay() {
    selectedDayName.textContent =
        getSelectedDayName(selectedAdminDate);

    selectedDateLabel.textContent =
        formatAdminDate(selectedAdminDate);

    adminDatePicker.value =
        getDateString(selectedAdminDate);
}

function changeSelectedDate(numberOfDays) {
    selectedAdminDate.setDate(
        selectedAdminDate.getDate() +
        numberOfDays
    );

    dayAvailabilityMessage.textContent = "";

    renderDashboard();
}


/* ========================================
   FULL-DAY AVAILABILITY
========================================= */

function isRegularClosedDate(dateString) {
    const date = createDateFromString(
        dateString
    );

    return salonSettings.closedDays.includes(
        date.getDay()
    );
}

function isPastDate(dateString) {
    const selectedDate =
        createDateFromString(dateString);

    const today = new Date();
    today.setHours(12, 0, 0, 0);

    return selectedDate < today;
}

function getActiveAppointmentsForDate(
    dateString
) {
    return getSavedAppointments().filter(
        function (appointment) {
            return (
                appointment.date ===
                    dateString &&
                appointment.status !==
                    "cancelled"
            );
        }
    );
}

function renderDayAvailability() {
    const dateString =
        getDateString(selectedAdminDate);

    const blockedDate =
        getBlockedDateRecord(dateString);

    const regularClosedDay =
        isRegularClosedDate(dateString);

    const activeAppointments =
        getActiveAppointmentsForDate(
            dateString
        );

    dayAvailabilityCard.classList.toggle(
        "is-blocked",
        Boolean(blockedDate)
    );

    dayAvailabilityCard.classList.toggle(
        "is-regularly-closed",
        regularClosedDay && !blockedDate
    );

    toggleDayBlockButton.classList.toggle(
        "unblock-day-button",
        Boolean(blockedDate)
    );

    if (blockedDate) {
        dayAvailabilityTitle.textContent =
            "Day is blocked";

        dayAvailabilityDescription.textContent =
            activeAppointments.length > 0
                ? activeAppointments.length === 1
                    ? "New bookings are disabled. The existing appointment remains saved."
                    : `New bookings are disabled. The existing ${
                        activeAppointments.length
                    } appointments remain saved.`
                : "Clients cannot book appointments on this day.";

        toggleDayBlockButton.textContent =
            "Reopen day";

        toggleDayBlockButton.disabled = false;

        return;
    }

    if (regularClosedDay) {
        dayAvailabilityTitle.textContent =
            "Regular closed day";

        dayAvailabilityDescription.textContent =
            "This day is already closed in the opening-hours settings.";

        toggleDayBlockButton.textContent =
            "Closed day";

        toggleDayBlockButton.disabled = true;

        return;
    }

    if (isPastDate(dateString)) {
        dayAvailabilityTitle.textContent =
            "Past date";

        dayAvailabilityDescription.textContent =
            "Blocking is no longer needed because this date has passed.";

        toggleDayBlockButton.textContent =
            "Date has passed";

        toggleDayBlockButton.disabled = true;

        return;
    }

    dayAvailabilityTitle.textContent =
        "Open for bookings";

    dayAvailabilityDescription.textContent =
        activeAppointments.length > 0
            ? activeAppointments.length === 1
                ? "Clients can book the remaining slots. There is currently 1 appointment."
                : `Clients can book the remaining slots. There are currently ${
                    activeAppointments.length
                } appointments.`
            : "Clients can choose an available time slot.";

    toggleDayBlockButton.textContent =
        "Block entire day";

    toggleDayBlockButton.disabled = false;
}

async function toggleSelectedDayBlock() {
    const dateString =
        getDateString(selectedAdminDate);

    const blockedDate =
        getBlockedDateRecord(dateString);

    const formattedDate =
        formatAdminDate(selectedAdminDate);

    const activeAppointments =
        getActiveAppointmentsForDate(
            dateString
        );

    let confirmationMessage = "";

    if (blockedDate) {
        confirmationMessage =
            `Do you want to reopen ${
                formattedDate
            } for bookings?`;
    } else if (activeAppointments.length > 0) {
        confirmationMessage =
            activeAppointments.length === 1
                ? `There is 1 appointment on ${formattedDate}. Blocking prevents new bookings but does not cancel the existing appointment. Do you want to continue?`
                : `There are ${
                    activeAppointments.length
                } appointments on ${formattedDate}. Blocking prevents new bookings but does not cancel existing appointments. Do you want to continue?`;
    } else {
        confirmationMessage =
            `Do you want to block ${
                formattedDate
            } for all new bookings?`;
    }

    if (!window.confirm(confirmationMessage)) {
        return;
    }

    const originalButtonText =
        toggleDayBlockButton.textContent;

    toggleDayBlockButton.disabled = true;
    toggleDayBlockButton.textContent =
        blockedDate
            ? "Opening..."
            : "Blocking...";

    dayAvailabilityMessage.textContent = "";

    let response;

    if (blockedDate) {
        response = await database
            .from("blocked_dates")
            .delete()
            .eq("id", blockedDate.id);
    } else {
        response = await database
            .from("blocked_dates")
            .insert({
                blocked_date: dateString
            });
    }

    if (response.error) {
        toggleDayBlockButton.disabled = false;
        toggleDayBlockButton.textContent =
            originalButtonText;

        dayAvailabilityMessage.textContent =
            "The change could not be saved. Please try again.";

        dayAvailabilityMessage.classList.add(
            "error"
        );

        return;
    }

    const datesLoaded =
        await loadBlockedDatesFromDatabase();

    if (!datesLoaded) {
        dayAvailabilityMessage.textContent =
            "The change was saved, but the view was not refreshed. Reload the page.";

        dayAvailabilityMessage.classList.add(
            "error"
        );

        toggleDayBlockButton.disabled = false;
        toggleDayBlockButton.textContent =
            originalButtonText;

        return;
    }

    renderDashboard();
    renderMonthCalendar();

    dayAvailabilityMessage.classList.remove(
        "error"
    );

    dayAvailabilityMessage.textContent =
        blockedDate
            ? "The day is open for bookings again."
            : "The day was successfully blocked for new bookings.";
}


/* ========================================
   DAILY STATISTICS
========================================= */

function updateDailyStatistics(
    appointmentsForDate
) {
    const activeAppointments =
        appointmentsForDate.filter(
            function (appointment) {
                return (
                    appointment.status !==
                    "cancelled"
                );
            }
        );

    const completedAppointments =
        appointmentsForDate.filter(
            function (appointment) {
                return (
                    appointment.status ===
                    "completed"
                );
            }
        );

    const totalRevenue =
        activeAppointments.reduce(
            function (total, appointment) {
                return (
                    total +
                    Number(appointment.price)
                );
            },
            0
        );

    appointmentsCount.textContent =
        activeAppointments.length;

    completedCount.textContent =
        completedAppointments.length;

    dailyRevenue.textContent =
        formatPrice(totalRevenue);
}


/* ========================================
   APPOINTMENT ACTIONS
========================================= */

function createAppointmentActions(appointment) {
    if (appointment.status !== "confirmed") {
        return "";
    }

    return `
        <div class="appointment-actions">
            <button
                class="action-button complete-button"
                type="button"
                data-action="complete"
            >
                Mark as completed
            </button>

            <button
                class="action-button cancel-button"
                type="button"
                data-action="cancel"
            >
                Cancel appointment
            </button>
        </div>
    `;
}


/* ========================================
   APPOINTMENT CARDS
========================================= */

function createAppointmentCard(appointment) {
    const safePhoneNumber =
        sanitizePhoneNumber(
            appointment.customerPhone
        );

    const noteContent =
        appointment.customerNote
            ? `
                <p class="appointment-note">
                    <strong>Note:</strong>
                    ${escapeHtml(
                        appointment.customerNote
                    )}
                </p>
            `
            : "";

    return `
        <article
            class="appointment-card ${escapeHtml(
                appointment.status
            )}"
            data-appointment-id="${escapeHtml(
                appointment.id
            )}"
        >
            <div class="appointment-card-top">
                <div class="appointment-time">
                    <strong>
                        ${escapeHtml(
                            appointment.time
                        )}
                    </strong>

                    <span>
                        ${escapeHtml(
                            appointment.duration
                        )} min
                    </span>
                </div>

                <span
                    class="status-badge ${escapeHtml(
                        appointment.status
                    )}"
                >
                    ${escapeHtml(
                        getStatusLabel(
                            appointment.status
                        )
                    )}
                </span>
            </div>

            <div class="appointment-customer">
                <h3>
                    ${escapeHtml(
                        appointment.customerName
                    )}
                </h3>

                <a href="tel:${safePhoneNumber}">
                    ${escapeHtml(
                        appointment.customerPhone
                    )}
                </a>
            </div>

            <div class="appointment-service">
                <div>
                    <span>Service</span>

                    <strong>
                        ${escapeHtml(
                            appointment.serviceName
                        )}
                    </strong>
                </div>

                <strong>
                    ${formatPrice(appointment.price)}
                </strong>
            </div>

            ${noteContent}

            ${createAppointmentActions(
                appointment
            )}
        </article>
    `;
}


/* ========================================
   RENDER APPOINTMENTS
========================================= */

function renderAppointments(
    appointmentsForDate
) {
    const filteredAppointments =
        appointmentsForDate
            .filter(function (appointment) {
                return (
                    activeStatusFilter === "all" ||
                    appointment.status ===
                        activeStatusFilter
                );
            })
            .sort(function (
                firstAppointment,
                secondAppointment
            ) {
                return firstAppointment.time.localeCompare(
                    secondAppointment.time
                );
            });

    if (filteredAppointments.length === 0) {
        appointmentsList.innerHTML = "";
        emptyState.hidden = false;

        return;
    }

    emptyState.hidden = true;

    appointmentsList.innerHTML =
        filteredAppointments
            .map(createAppointmentCard)
            .join("");
}


/* ========================================
   RENDER DASHBOARD
========================================= */

function renderDashboard() {
    updateDateDisplay();

    const selectedDateString =
        getDateString(selectedAdminDate);

    const appointmentsForDate =
        getSavedAppointments().filter(
            function (appointment) {
                return (
                    appointment.date ===
                    selectedDateString
                );
            }
        );

    updateDailyStatistics(
        appointmentsForDate
    );

    renderDayAvailability();

    renderAppointments(
        appointmentsForDate
    );
}


/* ========================================
   UPDATE APPOINTMENT STATUS
========================================= */

async function updateAppointmentStatus(
    appointmentId,
    newStatus
) {
    const response = await database
        .from("appointments")
        .update({
            status: newStatus,
            updated_at:
                new Date().toISOString()
        })
        .eq("id", appointmentId);

    if (response.error) {
        window.alert(
            "The appointment status cannot be changed."
        );

        return;
    }

    await loadAppointmentsFromDatabase();

    renderDashboard();
    renderMonthCalendar();
}


/* ========================================
   MANUAL BOOKING MODAL
========================================= */

function populateServiceOptions() {
    const serviceOptions =
        bookingServices
            .map(function (service) {
                return `
                    <option value="${service.id}">
                        ${service.name}
                        — ${service.duration} min
                    </option>
                `;
            })
            .join("");

    manualServiceInput.innerHTML = `
        <option value="">
            Choose a service
        </option>

        ${serviceOptions}
    `;
}

function openManualBookingModal() {
    manualDateInput.value =
        getDateString(selectedAdminDate);

    manualTimeInput.step =
        salonSettings.slotInterval * 60;

    manualBookingMessage.textContent = "";

    manualBookingModal.hidden = false;

    document.body.classList.add("modal-open");
}

function closeManualBookingModal() {
    manualBookingModal.hidden = true;

    manualBookingMessage.textContent = "";

    document.body.classList.remove("modal-open");
}


/* ========================================
   MANUAL BOOKING VALIDATION
========================================= */

function isManualAppointmentAvailable(
    service,
    dateString,
    time
) {
    const appointmentDate =
        createDateFromString(dateString);

    if (
        salonSettings.closedDays.includes(
            appointmentDate.getDay()
        )
    ) {
        return {
            isAvailable: false,
            message:
                "The salon is closed on the selected day."
        };
    }

    if (getBlockedDateRecord(dateString)) {
        return {
            isAvailable: false,
            message:
                "The selected day is blocked for new bookings."
        };
    }

    const startMinutes =
        convertTimeToMinutes(time);

    const endMinutes =
        startMinutes + service.duration;

    const openingMinutes =
        convertTimeToMinutes(
            salonSettings.openingTime
        );

    const closingMinutes =
        convertTimeToMinutes(
            salonSettings.closingTime
        );

    if (
        startMinutes < openingMinutes ||
        endMinutes > closingMinutes
    ) {
        return {
            isAvailable: false,
            message:
                "The appointment is outside salon opening hours."
        };
    }

    if (
        (
            startMinutes -
            openingMinutes
        ) %
            salonSettings.slotInterval !==
        0
    ) {
        return {
            isAvailable: false,
            message:
                `The appointment must start at ${
                    salonSettings.slotInterval
                } minutes.`
        };
    }

    const existingAppointments =
        getSavedAppointments().filter(
            function (appointment) {
                return (
                    appointment.date ===
                        dateString &&
                    appointment.status !==
                        "cancelled"
                );
            }
        );

    const hasOverlap =
        existingAppointments.some(
            function (appointment) {
                const existingStart =
                    convertTimeToMinutes(
                        appointment.time
                    );

                const existingEnd =
                    existingStart +
                    appointment.duration;

                return (
                    startMinutes <
                        existingEnd +
                        salonSettings.bufferMinutes &&
                    endMinutes +
                        salonSettings.bufferMinutes >
                        existingStart
                );
            }
        );

    if (hasOverlap) {
        return {
            isAvailable: false,
            message:
                "The selected appointment overlaps an existing appointment."
        };
    }

    return {
        isAvailable: true,
        message: ""
    };
}


/* ========================================
   MANUAL BOOKING SUBMISSION
========================================= */

async function createManualAppointment() {
    const selectedService =
        bookingServices.find(
            function (service) {
                return (
                    service.id ===
                    manualServiceInput.value
                );
            }
        );

    if (!selectedService) {
        manualBookingMessage.textContent =
            "Choose a service.";

        return;
    }

    const date =
        manualDateInput.value;

    const time =
        manualTimeInput.value;

    const customerName =
        manualCustomerNameInput.value.trim();

    const customerPhone =
        manualCustomerPhoneInput.value.trim();

    const customerNote =
        manualCustomerNoteInput.value.trim();

    const availability =
        isManualAppointmentAvailable(
            selectedService,
            date,
            time
        );

    if (!availability.isAvailable) {
        manualBookingMessage.textContent =
            availability.message;

        return;
    }

const response = await database.rpc(
    "create_appointment",
    {
        p_service_id:
            selectedService.id,

        p_appointment_date:
            date,

        p_appointment_time:
            time,

        p_customer_name:
            customerName,

        p_customer_phone:
            customerPhone,

        p_customer_email: null,

        p_customer_note:
            customerNote || null
    }
);

if (response.error) {
    manualBookingMessage.textContent =
        response.error.message;

    return;
}

await loadAppointmentsFromDatabase();

selectedAdminDate =
    createDateFromString(date);

manualBookingForm.reset();

closeManualBookingModal();

renderDashboard();
renderMonthCalendar();
    }

/* ========================================
   DASHBOARD VIEW
========================================= */

function showDashboardView(viewName) {
    activeDashboardView = viewName;

    const showDayView =
        viewName === "day";

    dailyView.hidden = !showDayView;
    monthView.hidden = showDayView;

    dayViewButton.classList.toggle(
        "active",
        showDayView
    );

    monthViewButton.classList.toggle(
        "active",
        !showDayView
    );

    if (showDayView) {
        renderDashboard();

        return;
    }

    displayedMonth = new Date(
        selectedAdminDate.getFullYear(),
        selectedAdminDate.getMonth(),
        1
    );

    displayedMonth.setHours(12, 0, 0, 0);

    renderMonthCalendar();
}


/* ========================================
   MONTH CALENDAR
========================================= */

function formatMonthLabel(date) {
    const monthLabel =
        new Intl.DateTimeFormat(
            "en-GB",
            {
                month: "long",
                year: "numeric"
            }
        ).format(date);

    return capitalizeFirstLetter(monthLabel);
}

function formatAppointmentCount(count) {
    if (count === 1) {
        return "1 appointment";
    }

    if (
        count >= 2 &&
        count <= 4
    ) {
        return `${count} appointments`;
    }

    return `${count} appointments`;
}

function getAppointmentsCountForDate(
    appointments,
    dateString
) {
    return appointments.filter(
        function (appointment) {
            return (
                appointment.date ===
                    dateString &&
                appointment.status !==
                    "cancelled"
            );
        }
    ).length;
}

function renderMonthCalendar() {
    const year =
        displayedMonth.getFullYear();

    const month =
        displayedMonth.getMonth();

    selectedMonthLabel.textContent =
        formatMonthLabel(displayedMonth);

    const firstDayOfMonth =
        new Date(year, month, 1);

    firstDayOfMonth.setHours(12, 0, 0, 0);

    const daysInMonth =
        new Date(
            year,
            month + 1,
            0
        ).getDate();

    /*
        JavaScript uses:
        Sunday = 0
        Monday = 1

        Our calendar starts with Monday,
        so we convert the weekday number.
    */
    const emptyDaysBeforeMonth =
        (
            firstDayOfMonth.getDay() + 6
        ) % 7;

    const appointments =
        getSavedAppointments();

    const todayString =
        getDateString(new Date());

    let calendarHtml = "";

    for (
        let emptyDay = 0;
        emptyDay < emptyDaysBeforeMonth;
        emptyDay += 1
    ) {
        calendarHtml += `
            <div
                class="calendar-empty-day"
                aria-hidden="true"
            ></div>
        `;
    }

    for (
        let day = 1;
        day <= daysInMonth;
        day += 1
    ) {
        const calendarDate =
            new Date(year, month, day);

        calendarDate.setHours(12, 0, 0, 0);

        const dateString =
            getDateString(calendarDate);

        const appointmentsOnDay =
            getAppointmentsCountForDate(
                appointments,
                dateString
            );

        const isToday =
            dateString === todayString;

        const isRegularClosedDay =
            salonSettings.closedDays.includes(
                calendarDate.getDay()
            );

        const isBlocked = Boolean(
            getBlockedDateRecord(dateString)
        );

        const dayClasses = [
            "calendar-day"
        ];

        if (appointmentsOnDay > 0) {
            dayClasses.push(
                "has-appointments"
            );
        }

        if (isToday) {
            dayClasses.push("today");
        }

        if (isRegularClosedDay) {
            dayClasses.push("closed");
        }

        if (isBlocked) {
            dayClasses.push("blocked");
        }

        const appointmentCountText =
            appointmentsOnDay > 0
                ? `
                    <span
                        class="calendar-appointment-count"
                    >
                        ${formatAppointmentCount(
                            appointmentsOnDay
                        )}
                    </span>
                `
                : "";

        let closedText = "";

        if (isBlocked) {
            closedText = `
                <span
                    class="calendar-appointment-count"
                >
                    Blocked
                </span>
            `;
        } else if (
            isRegularClosedDay &&
            appointmentsOnDay === 0
        ) {
            closedText = `
                    <span
                        class="calendar-appointment-count"
                    >
                        Closed
                    </span>
                `;
        }

        const availabilityLabel =
            isBlocked
                ? "blocked day"
                : isRegularClosedDay
                    ? "closed day"
                    : "open day";

        calendarHtml += `
            <button
                class="${dayClasses.join(" ")}"
                type="button"
                data-date="${dateString}"
                aria-label="${
                    formatAdminDate(calendarDate)
                }, ${
                    formatAppointmentCount(
                        appointmentsOnDay
                    )
                }, ${availabilityLabel}"
            >
                <span class="calendar-day-number">
                    ${day}
                </span>

                ${appointmentCountText}
                ${closedText}
            </button>
        `;
    }

    monthCalendar.innerHTML =
        calendarHtml;
}

function changeDisplayedMonth(
    numberOfMonths
) {
    displayedMonth.setMonth(
        displayedMonth.getMonth() +
        numberOfMonths
    );

    renderMonthCalendar();
}

/* ========================================
   REALTIME APPOINTMENTS
========================================= */

async function subscribeToAppointmentChanges() {
    if (appointmentsRealtimeChannel) {
        await database.removeChannel(
            appointmentsRealtimeChannel
        );
    }

    appointmentsRealtimeChannel =
        database
            .channel(
                "admin-appointment-changes"
            )
            .on(
                "postgres_changes",
                {
                    event: "*",
                    schema: "public",
                    table: "appointments"
                },
                async function () {
                    await loadAppointmentsFromDatabase();

                    renderDashboard();
                    renderMonthCalendar();
                }
            )
            .subscribe();
}

async function removeAppointmentSatscription() {
    if (!appointmentsRealtimeChannel) {
        return;
    }

    await database.removeChannel(
        appointmentsRealtimeChannel
    );

    appointmentsRealtimeChannel = null;
}

/* ========================================
   LOCAL DEMO ACCESS
========================================= */

function showLoginScreen() {
    adminLoginScreen.hidden = false;
    adminHeader.hidden = true;
    adminMain.hidden = true;

    loginMessage.textContent = "";
}

async function showAdminDashboard() {
    adminLoginScreen.hidden = true;
    adminHeader.hidden = false;
    adminMain.hidden = false;

    appointmentsList.innerHTML = `
        <p>Loading demo appointments...</p>
    `;

    await Promise.all([
        loadAppointmentsFromDatabase(),
        loadBlockedDatesFromDatabase()
    ]);

    renderDashboard();
    renderMonthCalendar();

    await subscribeToAppointmentChanges();
}

async function checkAdminSession() {
    showLoginScreen();
}

async function loginAdmin(event) {
    event.preventDefault();

    loginMessage.textContent = "";

    const originalButtonText =
        adminLoginButton.textContent;

    adminLoginButton.disabled = true;
    adminLoginButton.textContent =
        "Opening...";

    await showAdminDashboard();

    adminLoginButton.disabled = false;
    adminLoginButton.textContent =
        originalButtonText;
}

async function logoutAdmin() {
    logoutButton.disabled = true;

    await removeAppointmentSatscription();

    logoutButton.disabled = false;

    showLoginScreen();
}

/* ========================================
   EVENT LISTENERS
========================================= */

viewSwitcher.addEventListener(
    "click",
    function (event) {
        const selectedViewButton =
            event.target.closest(
                ".view-button"
            );

        if (!selectedViewButton) {
            return;
        }

        showDashboardView(
            selectedViewButton.dataset.view
        );
    }
);

previousMonthButton.addEventListener(
    "click",
    function () {
        changeDisplayedMonth(-1);
    }
);

nextMonthButton.addEventListener(
    "click",
    function () {
        changeDisplayedMonth(1);
    }
);

monthCalendar.addEventListener(
    "click",
    function (event) {
        const selectedCalendarDay =
            event.target.closest(
                ".calendar-day"
            );

        if (!selectedCalendarDay) {
            return;
        }

        selectedAdminDate =
            createDateFromString(
                selectedCalendarDay.dataset.date
            );

        dayAvailabilityMessage.textContent = "";

        showDashboardView("day");
    }
);

adminLoginForm.addEventListener(
    "submit",
    loginAdmin
);

logoutButton.addEventListener(
    "click",
    logoutAdmin
);

previousDayButton.addEventListener(
    "click",
    function () {
        changeSelectedDate(-1);
    }
);

nextDayButton.addEventListener(
    "click",
    function () {
        changeSelectedDate(1);
    }
);

todayButton.addEventListener(
    "click",
    function () {
        selectedAdminDate = new Date();

        selectedAdminDate.setHours(
            12,
            0,
            0,
            0
        );

        dayAvailabilityMessage.textContent = "";

        renderDashboard();
    }
);

adminDatePicker.addEventListener(
    "change",
    function () {
        if (!adminDatePicker.value) {
            return;
        }

        selectedAdminDate =
            createDateFromString(
                adminDatePicker.value
            );

        dayAvailabilityMessage.textContent = "";

        renderDashboard();
    }
);

statusFilters.addEventListener(
    "click",
    function (event) {
        const filterButton =
            event.target.closest(
                ".filter-button"
            );

        if (!filterButton) {
            return;
        }

        statusFilters
            .querySelectorAll(
                ".filter-button"
            )
            .forEach(function (button) {
                button.classList.remove(
                    "active"
                );
            });

        filterButton.classList.add("active");

        activeStatusFilter =
            filterButton.dataset.status;

        renderDashboard();
    }
);

appointmentsList.addEventListener(
    "click",
    function (event) {
        const actionButton =
            event.target.closest(
                ".action-button"
            );

        if (!actionButton) {
            return;
        }

        const appointmentCard =
            actionButton.closest(
                ".appointment-card"
            );

        const appointmentId =
            appointmentCard.dataset
                .appointmentId;

        if (
            actionButton.dataset.action ===
            "complete"
        ) {
            updateAppointmentStatus(
                appointmentId,
                "completed"
            );
        }

        if (
            actionButton.dataset.action ===
            "cancel"
        ) {
            const shouldCancel =
                window.confirm(
                    "Do you want to cancel this appointment?"
                );

            if (!shouldCancel) {
                return;
            }

            updateAppointmentStatus(
                appointmentId,
                "cancelled"
            );
        }
    }
);

openManualBookingButton.addEventListener(
    "click",
    openManualBookingModal
);

toggleDayBlockButton.addEventListener(
    "click",
    toggleSelectedDayBlock
);

closeModalButton.addEventListener(
    "click",
    closeManualBookingModal
);

manualBookingModal.addEventListener(
    "click",
    function (event) {
        if (
            event.target ===
            manualBookingModal
        ) {
            closeManualBookingModal();
        }
    }
);

manualBookingForm.addEventListener(
    "submit",
    async function (event) {
        event.preventDefault();

        await createManualAppointment();
    }
);

document.addEventListener(
    "keydown",
    function (event) {
        if (
            event.key === "Escape" &&
            !manualBookingModal.hidden
        ) {
            closeManualBookingModal();
        }
    }
);

/* ========================================
   INITIALIZE ADMIN
========================================= */

async function initializeAdmin() {
    const salonDataLoaded =
        await loadSalonDataFromDatabase();

    if (!salonDataLoaded) {
        loginMessage.textContent =
            "Salon data is currently unavailable.";

        return;
    }

    populateServiceOptions();

    await checkAdminSession();
}

initializeAdmin();
