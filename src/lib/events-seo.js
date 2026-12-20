import profileData from '../data/profile.json';

export function homeEventsSchemas(siteUrl, events) {
    const personId = `${siteUrl}/#person`;

    return events.map((event) => ({
        '@type': 'Event',
        name: event.name,
        startDate: event.startDate,
        endDate: event.endDate,
        eventAttendanceMode: 'https://schema.org/OfflineEventAttendanceMode',
        eventStatus: 'https://schema.org/EventScheduled',
        location: {
            '@type': 'Place',
            name: event.venue,
            address: {
                '@type': 'PostalAddress',
                addressLocality: event.location,
                addressCountry: event.countryId?.toUpperCase() || 'IN',
            },
        },
        url: event.url,
        organizer: { '@id': personId },
        performer: { '@id': personId },
        description: `${profileData.callsign} plans to attend ${event.name}.`,
    }));
}