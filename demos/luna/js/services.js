/* ========================================
   SALON DATA
========================================= */

let bookingServices = [];

let blockedDates = [];


/* ========================================
   BLOCKED DATES
========================================= */

function mapDatabaseBlockedDate(blockedDate) {
    return {
        id: blockedDate.id,
        date: blockedDate.blocked_date,
        createdAt: blockedDate.created_at
    };
}

function getBlockedDateRecord(dateString) {
    return blockedDates.find(
        function (blockedDate) {
            return blockedDate.date === dateString;
        }
    );
}

async function loadBlockedDatesFromDatabase() {
    const response = await database
        .from("blocked_dates")
        .select(`
            id,
            blocked_date,
            created_at
        `)
        .order("blocked_date");

    if (response.error) {
        blockedDates = [];

        return false;
    }

    blockedDates = (response.data || []).map(
        mapDatabaseBlockedDate
    );

    return true;
}

async function isDateBlockedInDatabase(
    dateString
) {
    const response = await database
        .from("blocked_dates")
        .select("id, blocked_date, created_at")
        .eq("blocked_date", dateString)
        .maybeSingle();

    if (response.error) {
        return Boolean(
            getBlockedDateRecord(dateString)
        );
    }

    blockedDates = blockedDates.filter(
        function (blockedDate) {
            return blockedDate.date !== dateString;
        }
    );

    if (response.data) {
        blockedDates.push(
            mapDatabaseBlockedDate(
                response.data
            )
        );
    }

    return Boolean(response.data);
}


/* ========================================
   LOAD DEMO DATA
========================================= */

async function loadSalonDataFromDatabase() {
    const [
        servicesResponse,
        settingsResponse
    ] = await Promise.all([
        database
            .from("services")
            .select(`
                id,
                name,
                description,
                duration_minutes,
                price,
                icon,
                display_order
            `)
            .eq("active", true)
            .order("display_order"),

        database
            .from("salon_settings")
            .select("*")
            .eq("id", 1)
            .single()
    ]);

    if (
        servicesResponse.error ||
        settingsResponse.error
    ) {
        return false;
    }

    bookingServices =
        servicesResponse.data.map(
            function (service) {
                return {
                    id: service.id,
                    name: service.name,
                    description:
                        service.description,
                    duration:
                        service.duration_minutes,
                    price: service.price,
                    icon:
                        service.icon || "💅"
                };
            }
        );

    const databaseSettings =
        settingsResponse.data;

    salonSettings.openingTime =
        databaseSettings.opening_time.slice(
            0,
            5
        );

    salonSettings.closingTime =
        databaseSettings.closing_time.slice(
            0,
            5
        );

    salonSettings.slotInterval =
        databaseSettings.slot_interval;

    salonSettings.bufferMinutes =
        databaseSettings.buffer_minutes;

    salonSettings.minimumBookingNotice =
        databaseSettings
            .minimum_booking_notice;

    salonSettings.daysAvailableInAdvance =
        databaseSettings
            .days_available_in_advance;

    salonSettings.closedDays =
        databaseSettings.closed_days;

    salonSettings.timezone =
        databaseSettings.timezone;

    /*
        The booking system can still load if the optional
        blocked_dates table has not been installed yet.
    */
    await loadBlockedDatesFromDatabase();

    return true;
}
