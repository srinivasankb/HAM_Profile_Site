import profileData from '../data/profile.json';

export function galleryPageSchemas(siteUrl, items) {
    const pageUrl = `${siteUrl}/gallery`;
    const personId = `${siteUrl}/#person`;

    const webpage = {
        '@type': 'CollectionPage',
        '@id': `${pageUrl}#webpage`,
        url: pageUrl,
        name: `Photo Gallery | ${profileData.callsign}`,
        description:
            'Amateur radio station photos, QSL cards, event moments, and awards from VU35KB.',
        inLanguage: 'en-IN',
        isPartOf: { '@id': `${siteUrl}/#website` },
        about: { '@id': personId },
    };

    const images = items.map((item) => ({
        '@type': 'ImageObject',
        '@id': `${pageUrl}#${encodeURIComponent(item.filename)}`,
        url: `${pageUrl}#${encodeURIComponent(item.filename)}`,
        contentUrl: `${siteUrl}/gallery_images/${item.filename}`,
        name: item.title,
        description: item.description,
        datePublished: item.date,
        author: { '@id': personId },
        copyrightHolder: { '@id': personId },
    }));

    return [webpage, ...images];
}