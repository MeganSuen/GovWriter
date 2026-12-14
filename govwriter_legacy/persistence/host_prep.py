"""Closed Host Prep StructuredInput keys.

These keys are the existing UI Host Prep PrepState person fields, not new
canonical fields and not CanonicalConcept records. Host duration is not a
Host field. Activity title/nature/style remain Activity form keys.
"""
from .codec import Invalid

SOURCE_UI_VERSION = 'govwriter-host-prep/1'
HOST_PREP_KEYS = ('role', 'customRole', 'customName')
LEADER_ROLES = ('董事长', '行长', '副书记', '分管副行长', '部门总', '部门副总')


def validate_host_prep_value(key, value):
    if key not in HOST_PREP_KEYS:
        raise Invalid('unregistered_field_key')
    if type(value) is not str:
        raise Invalid('host_prep_text_invalid')
    if len(value.encode('utf-8')) > 4096:
        raise Invalid('host_prep_input_too_large')
    if key == 'role' and value not in ('', *LEADER_ROLES):
        raise Invalid('host_role_invalid')
    if key in ('customRole', 'customName') and value != value.strip():
        # UI trims on confirm; stored snapshots keep the submitted exact text.
        return


def host_person(values):
    role = (values.get('role') or '').strip()
    custom_role = (values.get('customRole') or '').strip()
    custom_name = (values.get('customName') or '').strip()
    if role and (custom_role or custom_name):
        raise Invalid('host_identity_conflict')
    if custom_name:
        if custom_role:
            return f'{custom_role}（{custom_name}）'
        return custom_name
    if custom_role:
        raise Invalid('host_prep_required')
    if role in LEADER_ROLES:
        return role
    raise Invalid('host_prep_required')
