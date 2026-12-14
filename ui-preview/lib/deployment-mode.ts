export type GovWriterDeploymentMode = 'local-development' | 'preview' | 'production'

const configured = process.env.NEXT_PUBLIC_GOVWRITER_DEPLOYMENT_MODE

export const deploymentMode: GovWriterDeploymentMode =
  configured === 'local-development' || configured === 'production' ? configured : 'preview'

export const isLocalDevelopment = deploymentMode === 'local-development'
export const isProductionDeployment = deploymentMode === 'production'
