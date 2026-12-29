# Import all models to make them available when importing from models package
from .auth_model import RefreshToken
from .base_model import table_registry
from .department_model import Department
from .history_model import (
    AlertHistory,
    MaintenanceHistory,
    MaintenanceInfoHistory,
    PrinterTrashHistory,
    PrinterVisit,
    RefillHistory,
    StatusHistory,
)
from .maintenance_model import PrinterMaintenanceInfo
from .printer_model import Printer, Status
from .supply_model import Supply, SupplyType
from .user_model import (
    ApiKeyPermission,
    PermissionApiKey,
    PermissionUser,
    User,
    UserApiKey,
    UserConfiguration,
    UserPermission,
    UsersRoleSchema,
)

# Make all models available at package level
__all__ = [
    # Base
    "table_registry",
    # Department models
    "Department",
    # Printer models
    "Status",
    "Printer",
    # Supply models
    "SupplyType",
    "Supply",
    # Auth models
    "RefreshToken",
    # History models
    "PrinterTrashHistory",
    "PrinterVisit",
    "StatusHistory",
    "MaintenanceHistory",
    "MaintenanceInfoHistory",
    "RefillHistory",
    "AlertHistory",
    # User models
    "User",
    "PermissionUser",
    "UserConfiguration",
    "UserApiKey",
    "UserPermission",
    "UsersRoleSchema",
    "PermissionApiKey",
    "ApiKeyPermission",
    # Maintenance models
    "PrinterMaintenanceInfo",
]
