import axios from 'axios'

const api = axios.create({
  baseURL: import.meta.env.VITE_API_URL?.trim() || '/api',
  withCredentials: true,
  headers: { 'Content-Type': 'application/json' },
})

// Normalise error messages so every caller gets a plain Error object
api.interceptors.response.use(
  (response) => response,
  (error) => {
    const message = error.response?.data?.message || error.message
    return Promise.reject(new Error(message))
  }
)

export default api
