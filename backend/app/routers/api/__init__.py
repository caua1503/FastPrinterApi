from fastapi import APIRouter

from .auth_api import auth_router
from .dashboard_api import dashboard_router
from .department_api import department_router
from .history_api import history_router
from .maintenance_api import maintenance_router
from .permissions_api import permissions_router
from .printers_api import printer_router
from .public_api import public_router
from .status_api import status_router
from .supply_api import supply_router
from .user_api import user_router

api_router = APIRouter(prefix="/api/v1")

api_router.include_router(user_router, prefix="/user", tags=["api - user"])

api_router.include_router(auth_router, prefix="/auth", tags=["api - auth"])

api_router.include_router(printer_router, prefix="/printer", tags=["api - printer"])

api_router.include_router(public_router, prefix="/public", tags=["api - public"])

api_router.include_router(history_router, prefix="/history", tags=["api - history"])

api_router.include_router(supply_router, prefix="/supply", tags=["api - supply"])

api_router.include_router(status_router, prefix="/status", tags=["api - status"])

api_router.include_router(department_router, prefix="/department", tags=["api - department"])

api_router.include_router(dashboard_router, prefix="/core", tags=["api - core"])

api_router.include_router(maintenance_router, prefix="/core", tags=["api - core"])

api_router.include_router(permissions_router, prefix="/permissions", tags=["api - permissions"])


@api_router.get("/")
async def main():
    return {"message": "Funcionando, abra o /docs"}
