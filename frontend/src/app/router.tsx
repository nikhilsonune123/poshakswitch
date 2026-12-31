import {
  createBrowserRouter,
  type RouteObject,
} from 'react-router'

import App from '../App'
import NotFoundPage from './NotFoundPage'

export const routes: RouteObject[] = [
  {
    path: '/',
    element: <App />,
  },
  {
    path: '*',
    element: <NotFoundPage />,
  },
]

export const router = createBrowserRouter(routes, {
  basename: import.meta.env.BASE_URL,
})