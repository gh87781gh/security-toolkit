import { createBrowserRouter } from 'react-router-dom'
import { Home } from './routes/Home'
import { NewScan } from './routes/NewScan'
import { ScanPage } from './routes/ScanPage'

export const router = createBrowserRouter([
  { path: '/', element: <Home /> },
  { path: '/new', element: <NewScan /> },
  { path: '/scans/:id', element: <ScanPage /> },
])
