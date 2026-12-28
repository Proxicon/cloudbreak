// This private game is in development. Build the UI and server authority
// together. Either existing opt-out must also remove the other half.
export const developmentBuild = process.env.CLOUDBREAK_DEBUG !== '0' &&
  process.env.VITE_CLOUDBREAK_DEBUG !== '0'
