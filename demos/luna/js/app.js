/* ========================================
   SCREEN ELEMENTS
========================================= */

const screens = document.querySelectorAll(".screen");

const welcomeScreen =
    document.querySelector("#welcome-screen");

const serviceScreen =
    document.querySelector("#service-screen");

const dateTimeScreen =
    document.querySelector("#date-time-screen");

const customerDetailsScreen =
    document.querySelector("#customer-details-screen");

const confirmationScreen =
    document.querySelector("#confirmation-screen");

const myAppointmentsScreen =
    document.querySelector("#my-appointments-screen");

const customerAppointmentsList =
    document.querySelector("#customer-appointments-list");

const customerAppointmentsMessage =
    document.querySelector(
        "#customer-appointments-message"
    );

const salonWorkingHours =
    document.querySelector(
        "#salon-working-hours"
    );

/* ========================================
   BUTTONS
========================================= */

const startBookingButton =
    document.querySelector("#start-booking-button");

const viewAppointmentsButton =
    document.querySelector("#view-appointments-button");

const appointmentsBackButton =
    document.querySelector("#appointments-back-button");

const serviceBackButton =
    document.querySelector("#service-back-button");

const dateTimeBackButton =
    document.querySelector("#date-time-back-button");

const detailsBackButton =
    document.querySelector("#details-back-button");

const continueToDetailsButton =
    document.querySelector("#continue-to-details-button");


/* ========================================
   SERVICE ELEMENTS
========================================= */

const servicesList =
    document.querySelector("#services-list");

const selectedServiceName =
    document.querySelector("#selected-service-name");

const selectedServiceDuration =
    document.querySelector("#selected-service-duration");

const selectedServicePrice =
    document.querySelector("#selected-service-price");


/* ========================================
   DATE AND TIME ELEMENTS
========================================= */

const bookingDateInput =
    document.querySelector("#booking-date");

const timeInstruction =
    document.querySelector("#time-instruction");

const timeSlots =
    document.querySelector("#time-slots");


/* ========================================
   BOOKING SUMMARY ELEMENTS
========================================= */

const summaryService =
    document.querySelector("#summary-service");

const summaryDate =
    document.querySelector("#summary-date");

const summaryTime =
    document.querySelector("#summary-time");

const summaryPrice =
    document.querySelector("#summary-price");


/* ========================================
   BOOKING STATE
========================================= */

let selectedService = null;
let selectedDate = "";
let selectedTime = "";
let busyAppointments = [];

/* ========================================
   SCREEN NAVIGATION
========================================= */

function showScreen(screenToShow) {
    screens.forEach(function (screen) {
        screen.hidden = true;
    });

    screenToShow.hidden = false;

    window.scrollTo({
        top: 0,
        behavior: "smooth"
    });
}


/* ========================================
   PRICE FORMATTING
========================================= */

function formatPrice(price) {
    const formattedPrice =
        new Intl.NumberFormat("en-GB").format(price);

    return new Intl.NumberFormat("en-GB", { style: "currency", currency: "GBP", maximumFractionDigits: 0 }).format(price);
}


/* ========================================
   SERVICE CARDS
========================================= */

function renderServices() {
    servicesList.innerHTML = bookingServices
        .map(function (service) {
            return `
                <button
                    class="service-card"
                    type="button"
                    data-service-id="${service.id}"
                    aria-label="Choose a service ${service.name}"
                >
                    <span
                        class="service-icon"
                        aria-hidden="true"
                    >
                        ${service.icon}
                    </span>

                    <span class="service-information">
                        <strong>${service.name}</strong>

                        <span>
                            ${service.description}
                            · ${service.duration} min
                        </span>
                    </span>

                    <strong class="service-price">
                        ${formatPrice(service.price)}
                    </strong>
                </button>
            `;
        })
        .join("");
}


/* ========================================
   SERVICE SELECTION
========================================= */

function selectService(serviceId) {
    selectedService = bookingServices.find(
        function (service) {
            return service.id === serviceId;
        }
    );

    if (!selectedService) {
        return;
    }

    selectedServiceName.textContent =
        selectedService.name;

    selectedServiceDuration.textContent =
        `${selectedService.duration} min`;

    selectedServicePrice.textContent =
        formatPrice(selectedService.price);

    resetDateAndTimeSelection();

    showScreen(dateTimeScreen);
}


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

function formatBookingDate(dateString) {
    const date = createDateFromString(dateString);

    return new Intl.DateTimeFormat(
        "en-GB",
        {
            weekday: "long",
            day: "numeric",
            month: "long",
            year: "numeric"
        }
    ).format(date);
}

function setBookingDateLimits() {
    const today = new Date();

    const lastAvailableDate = new Date();

    lastAvailableDate.setDate(
        lastAvailableDate.getDate() +
        salonSettings.daysAvailableInAdvance
    );

    bookingDateInput.min =
        getDateString(today);

    bookingDateInput.max =
        getDateString(lastAvailableDate);
}


/* ========================================
   TIME HELPERS
========================================= */

function convertTimeToMinutes(time) {
    const [hours, minutes] =
        time.split(":").map(Number);

    return hours * 60 + minutes;
}

function convertMinutesToTime(totalMinutes) {
    const hours = Math.floor(
        totalMinutes / 60
    );

    const minutes =
        totalMinutes % 60;

    return [
        String(hours).padStart(2, "0"),
        String(minutes).padStart(2, "0")
    ].join(":");
}

function isSalonClosed(dateString) {
    const selectedBookingDate =
        createDateFromString(dateString);

    return salonSettings.closedDays.includes(
        selectedBookingDate.getDay()
    );
}

function isTimeTooSoon(
    dateString,
    startMinutes
) {
    const appointmentDateTime =
        new Date(
            `${dateString}T${convertMinutesToTime(
                startMinutes
            )}:00`
        );

    const earliestAvailableDateTime =
        new Date(
            Date.now() +
            salonSettings.minimumBookingNotice *
                60 *
                1000
        );

    return (
        appointmentDateTime <
        earliestAvailableDateTime
    );
}

/* ========================================
   CUSTOMER APPOINTMENT STORAGE
========================================= */

function createStoredCustomerAppointment(
    appointment
) {
    return {
        id: appointment.id,

        customerToken:
            appointment.customerToken,

        serviceId:
            appointment.serviceId,

        serviceName:
            appointment.serviceName,

        duration:
            appointment.duration,

        price:
            appointment.price,

        date:
            appointment.date,

        time:
            appointment.time,

        status:
            appointment.status,

        createdAt:
            appointment.createdAt
    };
}

function saveCustomerAppointment(
    appointment
) {
    const appointments =
        getCustomerAppointments();

    appointments.push(
        createStoredCustomerAppointment(
            appointment
        )
    );

    localStorage.setItem(
        storageKeys.customerAppointments,
        JSON.stringify(appointments)
    );
}

/* ========================================
   TIME AVAILABILITY
========================================= */

function isTimeSlotAvailable(startMinutes) {
    const newAppointmentEnd =
        startMinutes +
        selectedService.duration;

    return busyAppointments.every(
        function (appointment) {
            const existingStart =
                convertTimeToMinutes(
                    appointment.appointment_time
                );

            const existingEnd =
                existingStart +
                appointment.duration_minutes;

            const overlaps =
                startMinutes <
                    existingEnd +
                    salonSettings.bufferMinutes &&
                newAppointmentEnd +
                    salonSettings.bufferMinutes >
                    existingStart;

            return !overlaps;
        }
    );
}


/* ========================================
   AVAILABLE TIME SLOTS
========================================= */

async function generateTimeSlots(dateString) {
    selectedDate = dateString;
    selectedTime = "";

    timeSlots.innerHTML = "";

    continueToDetailsButton.disabled = true;

    if (!dateString) {
        timeInstruction.textContent =
            "Choose a date first.";

        return;
    }

    if (isSalonClosed(dateString)) {
        timeInstruction.textContent =
            "The salon is closed on the selected day. Choose another date.";

        return;
    }

    timeInstruction.textContent =
        "Checking day availability...";

    const requestedDate = dateString;

    const dateIsBlocked =
        await isDateBlockedInDatabase(
            dateString
        );

    if (
        bookingDateInput.value !==
        requestedDate
    ) {
        return;
    }

    if (dateIsBlocked) {
        timeInstruction.textContent =
            "The salon is closed on the selected date. Choose another date.";

        return;
    }

    timeInstruction.textContent =
        "Loading available times...";

    const response = await database.rpc(
        "get_busy_slots",
        {
            p_date: dateString
        }
    );

    /*
        Stop if the user selected another date
        while the previous request was loading.
    */
    if (
        bookingDateInput.value !==
        requestedDate
    ) {
        return;
    }

    if (response.error) {
        busyAppointments = [];

        timeInstruction.textContent =
            "Appointments are currently unavailable. Please try again.";

        return;
    }

    busyAppointments =
        response.data || [];

    const openingMinutes =
        convertTimeToMinutes(
            salonSettings.openingTime
        );

    const closingMinutes =
        convertTimeToMinutes(
            salonSettings.closingTime
        );

    const timeSlotOptions = [];

    for (
        let startMinutes = openingMinutes;
        startMinutes +
            selectedService.duration <=
            closingMinutes;
        startMinutes +=
            salonSettings.slotInterval
    ) {
        const time =
            convertMinutesToTime(
                startMinutes
            );

        const timeIsTooSoon =
            isTimeTooSoon(
                dateString,
                startMinutes
            );

        const timeIsAvailable =
            isTimeSlotAvailable(
                startMinutes
            );

        let unavailableReason = "";

        if (timeIsTooSoon) {
            unavailableReason =
                "Unavailable";
        } else if (!timeIsAvailable) {
            unavailableReason =
                "Booked";
        }

        timeSlotOptions.push({
            time: time,
            isAvailable:
                !timeIsTooSoon &&
                timeIsAvailable,
            unavailableReason:
                unavailableReason
        });
    }

    const hasAvailableTime =
        timeSlotOptions.some(
            function (timeSlot) {
                return (
                    timeSlot.isAvailable
                );
            }
        );

    timeInstruction.textContent =
        hasAvailableTime
            ? "Choose a time that works for you."
            : "There are no available times for the selected date.";

    timeSlots.innerHTML =
        timeSlotOptions
            .map(function (timeSlot) {
                const disabledAttribute =
                    timeSlot.isAvailable
                        ? ""
                        : "disabled";

                const statusText =
                    timeSlot.isAvailable
                        ? ""
                        : `
                            <small>
                                ${
                                    timeSlot
                                        .unavailableReason
                                }
                            </small>
                        `;

                return `
                    <button
                        class="time-slot"
                        type="button"
                        data-time="${timeSlot.time}"
                        ${disabledAttribute}
                    >
                        <span>
                            ${timeSlot.time}
                        </span>

                        ${statusText}
                    </button>
                `;
            })
            .join("");
}


/* ========================================
   TIME SELECTION
========================================= */

function selectTime(timeButton) {
    const allTimeButtons =
        timeSlots.querySelectorAll(".time-slot");

    allTimeButtons.forEach(function (button) {
        button.classList.remove("selected");
    });

    timeButton.classList.add("selected");

    selectedTime =
        timeButton.dataset.time;

    continueToDetailsButton.disabled = false;
}


/* ========================================
   BOOKING SUMMARY
========================================= */

function updateBookingSummary() {
    summaryService.textContent =
        selectedService.name;

    summaryDate.textContent =
        formatBookingDate(selectedDate);

    summaryTime.textContent =
        selectedTime;

    summaryPrice.textContent =
        formatPrice(selectedService.price);
}

/* ========================================
   CONFIRMATION DETAILS
========================================= */

function updateConfirmationDetails(appointment) {
    confirmationService.textContent =
        appointment.serviceName;

    confirmationDate.textContent =
        formatBookingDate(appointment.date);

    confirmationTime.textContent =
        appointment.time;

    confirmationName.textContent =
        appointment.customerName;

    confirmationPhone.textContent =
        appointment.customerPhone;

    confirmationPrice.textContent =
        formatPrice(appointment.price);
}

/* ========================================
   FORM ELEMENTS
========================================= */

const bookingForm =
    document.querySelector("#booking-form");

const customerNameInput =
    document.querySelector("#customer-name");

const customerPhoneInput =
    document.querySelector("#customer-phone");

const customerEmailInput =
    document.querySelector("#customer-email");

const customerNoteInput =
    document.querySelector("#customer-note");

const bookingFormMessage =
    document.querySelector(
        "#booking-form-message"
    );

const bookingSatmitButton =
    bookingForm.querySelector(
        'button[type="submit"]'
    );

/* ========================================
   CONFIRMATION ELEMENTS
========================================= */

const confirmationService =
    document.querySelector("#confirmation-service");

const confirmationDate =
    document.querySelector("#confirmation-date");

const confirmationTime =
    document.querySelector("#confirmation-time");

const confirmationName =
    document.querySelector("#confirmation-name");

const confirmationPhone =
    document.querySelector("#confirmation-phone");

const confirmationPrice =
    document.querySelector("#confirmation-price");

const newBookingButton =
    document.querySelector("#new-booking-button");

/* ========================================
   RESET DATE AND TIME
========================================= */

function resetDateAndTimeSelection() {
    selectedDate = "";
    selectedTime = "";

    bookingDateInput.value = "";

    timeSlots.innerHTML = "";

    timeInstruction.textContent =
        "Choose a date first.";

    continueToDetailsButton.disabled = true;
}

/* ========================================
   CUSTOMER APPOINTMENTS
========================================= */

function getCustomerAppointments() {
    const savedAppointments =
        localStorage.getItem(
            storageKeys.customerAppointments
        );

    if (!savedAppointments) {
        return [];
    }

    try {
        const appointments =
            JSON.parse(savedAppointments);

        if (!Array.isArray(appointments)) {
            return [];
        }

        return appointments.map(
            createStoredCustomerAppointment
        );
    } catch (error) {
        console.error(
            "Error loading appointments:",
            error
        );

        return [];
    }
}

function cleanCustomerAppointmentStorage() {
    const savedAppointments =
        localStorage.getItem(
            storageKeys.customerAppointments
        );

    if (!savedAppointments) {
        return;
    }

    const cleanedAppointments =
        getCustomerAppointments();

    localStorage.setItem(
        storageKeys.customerAppointments,
        JSON.stringify(
            cleanedAppointments
        )
    );
}

function formatCustomerAppointmentDate(dateString) {
    const date = new Date(
        `${dateString}T00:00:00`
    );

    return new Intl.DateTimeFormat(
        "en-GB",
        {
            day: "numeric",
            month: "long",
            year: "numeric"
        }
    ).format(date);
}

function getCustomerStatusLabel(status) {
    const statusLabels = {
        pending: "Pending",
        confirmed: "Confirmed",
        completed: "Completed",
        cancelled: "Cancelled"
    };

    return (
        statusLabels[status] ||
        "Pending"
    );
}

function createAppointmentDetail(
    label,
    value
) {
    const detail = document.createElement("p");
    const detailLabel =
        document.createElement("span");
    const detailValue =
        document.createElement("strong");

    detail.className =
        "customer-appointment-detail";

    detailLabel.textContent = `${label}: `;
    detailValue.textContent = value;

    detail.append(
        detailLabel,
        detailValue
    );

    return detail;
}

async function cancelCustomerAppointment(
    appointment,
    cancelButton
) {
    const customerConfirmed =
        window.confirm(
            `Do you want to cancel the appointment on ${appointment.date} at ${appointment.time}?`
        );

    if (!customerConfirmed) {
        return;
    }

    const originalButtonText =
        cancelButton.textContent;

    cancelButton.disabled = true;
    cancelButton.textContent =
        "Cancelling...";

    customerAppointmentsMessage.textContent = "";

    try {
        const response =
            await database.rpc(
                "cancel_appointment",
                {
                    p_appointment_id:
                        appointment.id,

                    p_customer_token:
                        appointment.customerToken
                }
            );

        if (response.error) {
            throw response.error;
        }

        const appointments =
            getCustomerAppointments();

        const updatedAppointments =
            appointments.map(
                function (savedAppointment) {
                    if (
                        savedAppointment.id ===
                        appointment.id
                    ) {
                        return {
                            ...savedAppointment,
                            status: "cancelled"
                        };
                    }

                    return savedAppointment;
                }
            );

        localStorage.setItem(
            storageKeys.customerAppointments,
            JSON.stringify(
                updatedAppointments
            )
        );

        renderCustomerAppointments();

        customerAppointmentsMessage.textContent =
            "Appointment cancelled successfully.";
    } catch (error) {
        console.error(
            "Cancellation error:",
            error
        );

        customerAppointmentsMessage.textContent =
            error.message ||
            "The appointment cannot be cancelled right now.";

        cancelButton.disabled = false;
        cancelButton.textContent =
            originalButtonText;
    }
}

async function syncCustomerAppointments() {
    const appointments =
        getCustomerAppointments();

    if (appointments.length === 0) {
        return true;
    }

    let synchronizationFailed = false;

    const synchronizedAppointments =
        await Promise.all(
            appointments.map(
                async function (appointment) {
                    try {
                        const response =
                            await database.rpc(
                                "get_customer_appointment_status",
                                {
                                    p_appointment_id:
                                        appointment.id,

                                    p_customer_token:
                                        appointment.customerToken
                                }
                            );

                        if (response.error) {
                            throw response.error;
                        }

                        const databaseStatus =
                            response.data?.[0]
                                ?.appointment_status;

                        if (!databaseStatus) {
                            return appointment;
                        }

                        return {
                            ...appointment,
                            status: databaseStatus
                        };
                    } catch (error) {
                        synchronizationFailed = true;

                        console.error(
                            "Appointment status could not be loaded:",
                            error
                        );

                        return appointment;
                    }
                }
            )
        );

    localStorage.setItem(
        storageKeys.customerAppointments,
        JSON.stringify(
            synchronizedAppointments
        )
    );

    return !synchronizationFailed;
}

function renderCustomerAppointments() {
    const appointments =
        getCustomerAppointments();

    customerAppointmentsList.replaceChildren();

    if (appointments.length === 0) {
        const emptyMessage =
            document.createElement("p");

        emptyMessage.className =
            "customer-appointments-empty";

        emptyMessage.textContent =
            "You currently have no saved appointments.";

        customerAppointmentsList.append(
            emptyMessage
        );

        return;
    }

    const currentDateAndTime = new Date();

    function getAppointmentDateTime(
        appointment
    ) {
        return new Date(
            `${appointment.date}T${appointment.time}`
        );
    }

    function isUpcomingAppointment(
        appointment
    ) {
        const appointmentIsActive =
            appointment.status !== "cancelled" &&
            appointment.status !== "completed";

        return (
            appointmentIsActive &&
            getAppointmentDateTime(
                appointment
            ) > currentDateAndTime
        );
    }

    const upcomingAppointments =
        appointments
            .filter(isUpcomingAppointment)
            .sort(function (first, second) {
                return (
                    getAppointmentDateTime(first) -
                    getAppointmentDateTime(second)
                );
            });

    const previousAppointments =
        appointments
            .filter(function (appointment) {
                return !isUpcomingAppointment(
                    appointment
                );
            })
            .sort(function (first, second) {
                return (
                    getAppointmentDateTime(second) -
                    getAppointmentDateTime(first)
                );
            });

    function createCustomerAppointmentCard(
        appointment,
        isUpcoming
    ) {
        const card =
            document.createElement("article");

        const header =
            document.createElement("div");

        const serviceName =
            document.createElement("h3");

        const status =
            document.createElement("span");

        const appointmentDateTime =
            getAppointmentDateTime(
                appointment
            );

        const appointmentHasPassed =
            appointmentDateTime <=
                currentDateAndTime &&
            appointment.status !== "cancelled" &&
            appointment.status !== "completed";

        card.className =
            "customer-appointment-card";

        header.className =
            "customer-appointment-header";

        serviceName.textContent =
            appointment.serviceName;

        if (appointmentHasPassed) {
            status.className =
                "customer-appointment-status status-past";

            status.textContent = "Past";
        } else {
            status.className =
                `customer-appointment-status status-${appointment.status}`;

            status.textContent =
                getCustomerStatusLabel(
                    appointment.status
                );
        }

        header.append(
            serviceName,
            status
        );

        card.append(
            header,
            createAppointmentDetail(
                "Date",
                formatCustomerAppointmentDate(
                    appointment.date
                )
            ),
            createAppointmentDetail(
                "Time",
                appointment.time
            ),
            createAppointmentDetail(
                "Duration",
                `${appointment.duration} min`
            ),
            createAppointmentDetail(
                "Price",
                formatPrice(appointment.price)
            )
        );

        if (isUpcoming) {
            const cancelButton =
                document.createElement("button");

            cancelButton.className =
                "cancel-appointment-button";

            cancelButton.type = "button";

            cancelButton.textContent =
                "Cancel appointment";

            cancelButton.addEventListener(
                "click",
                function () {
                    cancelCustomerAppointment(
                        appointment,
                        cancelButton
                    );
                }
            );

            card.append(cancelButton);
        }

        return card;
    }

    function renderAppointmentGroup(
        title,
        groupAppointments,
        emptyText
    ) {
        const group =
            document.createElement("section");

        const heading =
            document.createElement("h3");

        group.className =
            "customer-appointments-group";

        heading.className =
            "customer-appointments-group-title";

        heading.textContent = title;

        group.append(heading);

        if (groupAppointments.length === 0) {
            const emptyMessage =
                document.createElement("p");

            emptyMessage.className =
                "customer-appointments-empty";

            emptyMessage.textContent =
                emptyText;

            group.append(emptyMessage);
        } else {
            groupAppointments.forEach(
                function (appointment) {
                    group.append(
                        createCustomerAppointmentCard(
                            appointment,
                            title ===
                                "Upcoming appointments"
                        )
                    );
                }
            );
        }

        customerAppointmentsList.append(
            group
        );
    }

    renderAppointmentGroup(
        "Upcoming appointments",
        upcomingAppointments,
        "You have no upcoming appointments."
    );

    if (previousAppointments.length > 0) {
        renderAppointmentGroup(
            "Past and cancelled appointments",
            previousAppointments,
            ""
        );
    }
}



/* ========================================
   EVENT LISTENERS
========================================= */

startBookingButton.addEventListener(
    "click",
    function () {
        showScreen(serviceScreen);
    }
);

viewAppointmentsButton.addEventListener(
    "click",
    async function () {
        showScreen(myAppointmentsScreen);

        customerAppointmentsMessage.textContent =
            "Loading appointments...";

        const synchronizationSucceeded =
            await syncCustomerAppointments();

        renderCustomerAppointments();

        customerAppointmentsMessage.textContent =
            synchronizationSucceeded
                ? ""
                : "Some appointment statuses cannot be refreshed right now.";
    }
);

appointmentsBackButton.addEventListener(
    "click",
    function () {
        showScreen(welcomeScreen);
    }
);

serviceBackButton.addEventListener(
    "click",
    function () {
        showScreen(welcomeScreen);
    }
);

dateTimeBackButton.addEventListener(
    "click",
    function () {
        showScreen(serviceScreen);
    }
);

detailsBackButton.addEventListener(
    "click",
    function () {
        showScreen(dateTimeScreen);
    }
);

servicesList.addEventListener(
    "click",
    function (event) {
        const serviceCard =
            event.target.closest(".service-card");

        if (!serviceCard) {
            return;
        }

        selectService(
            serviceCard.dataset.serviceId
        );
    }
);

bookingDateInput.addEventListener(
    "change",
    function () {
        generateTimeSlots(
            bookingDateInput.value
        );
    }
);

timeSlots.addEventListener(
    "click",
    function (event) {
        const timeButton =
            event.target.closest(".time-slot");

        if (!timeButton) {
            return;
        }

        selectTime(timeButton);
    }
);

continueToDetailsButton.addEventListener(
    "click",
    function () {
        if (
            !selectedService ||
            !selectedDate ||
            !selectedTime
        ) {
            return;
        }

        updateBookingSummary();

        showScreen(customerDetailsScreen);
    }
);

bookingForm.addEventListener(
    "submit",
    async function (event) {
        event.preventDefault();

        const customerName =
            customerNameInput.value.trim();

        const customerPhone =
            customerPhoneInput.value.trim();

        const customerEmail =
            customerEmailInput.value.trim();

        const customerNote =
            customerNoteInput.value.trim();

        if (!customerName || !customerPhone) {
            return;
        }

        bookingFormMessage.textContent = "";

        const originalButtonText =
            bookingSatmitButton.textContent;

        bookingSatmitButton.disabled = true;

        bookingSatmitButton.textContent =
            "Saving appointment...";

        try {
            const response =
                await database.rpc(
                    "create_appointment",
                    {
                        p_service_id:
                            selectedService.id,

                        p_appointment_date:
                            selectedDate,

                        p_appointment_time:
                            selectedTime,

                        p_customer_name:
                            customerName,

                        p_customer_phone:
                            customerPhone,

                        p_customer_email:
                            customerEmail || null,

                        p_customer_note:
                            customerNote || null
                    }
                );

            if (response.error) {
                throw response.error;
            }

            const savedAppointment =
                response.data?.[0];

            if (!savedAppointment) {
                throw new Error(
                    "The booking was not saved."
                );
            }

            const customerAppointment = {
                id:
                    savedAppointment
                        .appointment_id,

                customerToken:
                    savedAppointment
                        .customer_token,

                serviceId:
                    selectedService.id,

                serviceName:
                    selectedService.name,

                duration:
                    selectedService.duration,

                price:
                    selectedService.price,

                date:
                    selectedDate,

                time:
                    selectedTime,

                customerName:
                    customerName,

                customerPhone:
                    customerPhone,

                customerEmail:
                    customerEmail,

                customerNote:
                    customerNote,

                status: "confirmed",

                createdAt:
                    new Date().toISOString()
            };

            saveCustomerAppointment(
                customerAppointment
            );

            updateConfirmationDetails(
                customerAppointment
            );

            bookingForm.reset();

            showScreen(confirmationScreen);
        } catch (error) {
            const errorMessage =
                error.message ||
                "The appointment cannot be saved.";

            const appointmentWasTaken =
                errorMessage.includes(
                    "is no longer available"
                );

            const selectedDayWasBlocked =
                errorMessage.includes(
                    "The salon is closed on the selected day"
                );

            if (
                appointmentWasTaken ||
                selectedDayWasBlocked
            ) {
                await generateTimeSlots(
                    selectedDate
                );

                showScreen(dateTimeScreen);

                timeInstruction.textContent =
                    selectedDayWasBlocked
                        ? "The salon has since been closed for the selected day. Choose another date."
                        : "The selected time has just been booked. Choose another time.";
            } else {
                bookingFormMessage.textContent =
                    errorMessage;
            }
        } finally {
            bookingSatmitButton.disabled = false;

            bookingSatmitButton.textContent =
                originalButtonText;
        }
    }
);

newBookingButton.addEventListener(
    "click",
    function () {
        resetDateAndTimeSelection();

        selectedService = null;

        showScreen(serviceScreen);
    }
);


/* ========================================
   INITIALIZE APPLICATION
========================================= */

function formatSalonWorkingDays() {
    const closedDays = [
        ...salonSettings.closedDays
    ].sort();

    if (closedDays.length === 0) {
        return "Every day";
    }

    if (
        closedDays.length === 1 &&
        closedDays[0] === 0
    ) {
        return "Monday–Saturday";
    }

    if (
        closedDays.length === 2 &&
        closedDays[0] === 0 &&
        closedDays[1] === 6
    ) {
        return "Monday–Friday";
    }

    const days = [
        { number: 1, name: "Mon" },
        { number: 2, name: "Tue" },
        { number: 3, name: "Wed" },
        { number: 4, name: "Thu" },
        { number: 5, name: "Fri" },
        { number: 6, name: "Sat" },
        { number: 0, name: "Sun" }
    ];

    return days
        .filter(function (day) {
            return !closedDays.includes(
                day.number
            );
        })
        .map(function (day) {
            return day.name;
        })
        .join(", ");
}

function updateSalonWorkingHours() {
    salonWorkingHours.textContent =
        `${formatSalonWorkingDays()}, ` +
        `${salonSettings.openingTime}–` +
        `${salonSettings.closingTime}`;
}

async function initializeApplication() {
    cleanCustomerAppointmentStorage();
    
    startBookingButton.disabled = true;

    const salonDataLoaded =
        await loadSalonDataFromDatabase();

    if (!salonDataLoaded) {
        startBookingButton.textContent =
            "Booking is currently unavailable";

        return;
    }

    renderServices();
    setBookingDateLimits();
    updateSalonWorkingHours();

    startBookingButton.disabled = false;
}

initializeApplication();
