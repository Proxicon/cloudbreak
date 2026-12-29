// One client runs at the site root or under the isolated preview path.
// Keep the existing preview preference keys when the deployment is upgraded.
export const preview=typeof location!=='undefined'&&location.pathname?.startsWith('/__flood-preview/')
export const basePath=preview?'/__flood-preview/':'/'
