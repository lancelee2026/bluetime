import { appRoot, getAppMeta, requireSlug } from './lib/factory.mjs';
import { validateListing } from './lib/listing.mjs';

const slug = requireSlug();
await validateListing(await getAppMeta(slug), appRoot(slug));
console.log(`✓ Listing: ${slug}`);
