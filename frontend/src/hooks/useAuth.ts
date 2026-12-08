import { useQuery, useQueryClient } from "@tanstack/react-query"
import { useNavigate } from "@tanstack/react-router"

import { type UserPublic, UsersService } from "@/client"
import { client } from "@/client/client.gen"
import useCustomToast from "./useCustomToast"

const isLoggedIn = () => {
  return localStorage.getItem("cadence_guest_session") === "1"
}

const useAuth = () => {
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const { showErrorToast } = useCustomToast()

  const { data: user } = useQuery<UserPublic>({
    queryKey: ["currentUser"],
    queryFn: async () => (await UsersService.readUserMe()).data,
    enabled: isLoggedIn(),
  })

  const logout = async () => {
    if (
      !window.confirm(
        "Ending this guest session removes access to this workspace. Export a backup first if you may need it.",
      )
    ) {
      return
    }
    try {
      await client.delete<{ message: string }, unknown, true>({
        url: "/api/v1/guest/session",
      })
    } catch {
      showErrorToast("Could not end the guest session")
      return
    }
    localStorage.removeItem("cadence_guest_session")
    queryClient.clear()
    navigate({ to: "/" })
  }

  return {
    logout,
    user,
  }
}

export { isLoggedIn }
export default useAuth
