import json

from django import forms
from django.contrib.auth.forms import (
    AuthenticationForm,
    PasswordResetForm,
    SetPasswordForm,
    SetPasswordMixin,
    UserCreationForm,
)
from django.contrib.auth.models import User
from django.contrib.auth.validators import UnicodeUsernameValidator

from gigs.models import Band, BandInterest, Listing

# ==========================================
# --- HELPER MIXINS ---
# ==========================================

def _model_max_length(model, field):
    return model._meta.get_field(field).max_length


class FormFieldMixin(forms.BaseForm):
    """
    Prepares a form for gigs/_field.html: sets the words around each field, starts
    focus at the first wrong field, and gives fields.js the message for an empty one.
    """
    labels: dict[str, str] = {}
    hints: dict[str, str] = {}
    required_messages: dict[str, str] = {}

    def __init__(self, *args, **kwargs):
        super().__init__(*args, **kwargs)
        for name, field in self.fields.items():
            field.label = self.labels.get(name, field.label)
            field.help_text = self.hints.get(name, '')
            field.widget.attrs.pop('autofocus', None)
            if name in self.required_messages:
                field.error_messages['required'] = self.required_messages[name]
                field.widget.attrs['data-required'] = self.required_messages[name]

    def add_error(self, field, error):
        super().add_error(field, error)
        wrong = [field for name, field in self.fields.items() if name in self.errors]
        for position, field in enumerate(wrong):
            field.widget.attrs['autofocus'] = position == 0


class NewPasswordMixin(SetPasswordMixin):
    """Shows what is wrong with a new password next to the first of its two fields."""

    def validate_password_for_user(self, user, password_field_name='password2'):
        super().validate_password_for_user(user, password_field_name.replace('2', '1'))


# ==========================================
# --- AUTHENTICATION FORMS ---
# ==========================================

PASSWORD_HINT = 'At least 8 characters, not only numbers, and not a common password.'
EMAIL_REQUIRED = 'Enter your email address.'
PASSWORD_REQUIRED = 'Enter a password.'
PASSWORD_AGAIN_REQUIRED = 'Enter the password again.'
BAND_NAME_MAX_LENGTH = _model_max_length(Band, 'name')
BAND_NAME_MESSAGE = f'Please enter a band or venue name of up to {BAND_NAME_MAX_LENGTH} characters.'


class SignInForm(FormFieldMixin, AuthenticationForm):
    required_messages = {'username': 'Enter your username.', 'password': 'Enter your password.'}

    def get_invalid_login_error(self):
        return forms.ValidationError({'password': 'Username or password was incorrect. Please try again.'})


class UserSignUpForm(FormFieldMixin, NewPasswordMixin, UserCreationForm):
    """
    Custom user registration form requiring an email address, an account type
    and, for a band, its name.
    """
    user_type = forms.ChoiceField(
        choices=[('musician', 'Musician'), ('band', 'Band or venue')],
        initial='musician',
        error_messages=dict.fromkeys(('required', 'invalid_choice'), 'Please select an account type.'),
    )
    band_name = forms.CharField(required=False, widget=forms.TextInput(attrs={
        'autocomplete': 'organization', 'maxlength': BAND_NAME_MAX_LENGTH, 'required': True}))
    email = forms.EmailField(required=True, widget=forms.EmailInput(attrs={'autocomplete': 'email'}))

    field_order = ['user_type', 'band_name', 'username', 'email', 'password1', 'password2']
    labels = {'band_name': 'Band or venue name', 'email': 'Email address', 'password2': 'Password again'}
    hints = {'username': 'Letters, numbers and @ . + - _ only.', 'password1': PASSWORD_HINT}
    required_messages = {
        'band_name': BAND_NAME_MESSAGE, 'username': 'Enter a username.', 'email': EMAIL_REQUIRED,
        'password1': PASSWORD_REQUIRED, 'password2': PASSWORD_AGAIN_REQUIRED,
    }

    class Meta(UserCreationForm.Meta):
        fields = ('username', 'email')

    def clean(self):
        cleaned_data = super().clean()
        band_name = self.cleaned_data.get('band_name', '')
        if self.cleaned_data.get('user_type') == 'band' and not 0 < len(band_name) <= BAND_NAME_MAX_LENGTH:
            self.add_error('band_name', BAND_NAME_MESSAGE)
        return cleaned_data

    def refuse_taken_username(self):
        self.add_error('username', User._meta.get_field('username').error_messages['unique'])


class ForgottenPasswordForm(FormFieldMixin, PasswordResetForm):
    labels = {'email': 'Email address'}
    required_messages = {'email': EMAIL_REQUIRED}


class NewPasswordForm(FormFieldMixin, NewPasswordMixin, SetPasswordForm):
    labels = {'new_password2': 'New password again'}
    hints = {'new_password1': PASSWORD_HINT}
    required_messages = {'new_password1': PASSWORD_REQUIRED, 'new_password2': PASSWORD_AGAIN_REQUIRED}


# ==========================================
# --- PROFILE EDIT (AJAX) INPUT FORMS ---
# ==========================================
# These validate the payload sent by the "My profile" page before anything is
# written. The field names match the keys the page sends, not the model fields.

class AccountEditForm(forms.Form):
    """Account details shared by musicians and bands."""
    username = forms.CharField(max_length=150, validators=[UnicodeUsernameValidator()])
    firstname = forms.CharField(max_length=150, required=False)
    surname = forms.CharField(max_length=150, required=False)

    def __init__(self, *args, user, **kwargs):
        super().__init__(*args, **kwargs)
        self.user = user

    def clean_username(self):
        username = self.cleaned_data['username']
        if User.objects.exclude(pk=self.user.pk).filter(username=username).exists():
            raise forms.ValidationError('That username is already taken.', code='username_taken')
        return username


class MusicianEditForm(forms.Form):
    about = forms.CharField(max_length=500)
    instruments = forms.CharField(max_length=100)
    # Blank means "leave the saved age unchanged", as before.
    age = forms.IntegerField(required=False, min_value=0, max_value=150)
    profile_picture = forms.ImageField(required=False)
    media_links = forms.Field(required=False)
    delete_media = forms.Field(required=False)

    @staticmethod
    def _json_list(value, field_name):
        if value in (None, ''):
            return []
        if isinstance(value, str):
            try:
                value = json.loads(value)
            except ValueError:
                raise forms.ValidationError('Must be a list.', code='invalid')
        if not isinstance(value, list):
            raise forms.ValidationError('Must be a list.', code='invalid')
        return value

    def clean_media_links(self):
        url_field = forms.URLField()
        links = []
        for item in self._json_list(self.cleaned_data.get('media_links'), 'media_links'):
            if not isinstance(item, str):
                raise forms.ValidationError('Each link must be text.', code='invalid')
            item = item.strip()
            if item:
                links.append(url_field.clean(item))
        return links

    def clean_delete_media(self):
        ids = []
        for item in self._json_list(self.cleaned_data.get('delete_media'), 'delete_media'):
            # The page may include placeholder ids such as "pending-1" for links not yet saved.
            if isinstance(item, int) and not isinstance(item, bool):
                ids.append(item)
            elif isinstance(item, str) and item.isascii() and item.isdigit():
                ids.append(int(item))
        return ids


class BandEditForm(forms.Form):
    about = forms.CharField(max_length=500)
    # Blank means "leave the saved name unchanged", as before.
    band_name = forms.CharField(max_length=50, required=False)
    profile_picture = forms.ImageField(required=False)


# ==========================================
# --- JSON ENDPOINT FORMS ---
# ==========================================

class ListingCreateForm(forms.Form):
    """Validates the JSON body of create_gig_listing against the Listing model's limits."""
    title = forms.CharField(max_length=_model_max_length(Listing, 'title'))
    req_instruments = forms.CharField(max_length=_model_max_length(Listing, 'req_instruments'))
    date = forms.DateField(input_formats=['%Y-%m-%d'])
    description = forms.CharField(max_length=_model_max_length(Listing, 'description'))
    location = forms.CharField(max_length=_model_max_length(Listing, 'location'))


class InterestMessageForm(forms.Form):
    """Validates a band's reach-out message (capped at the model's max_length)."""
    message = forms.CharField(max_length=_model_max_length(BandInterest, 'message'))


INTEREST_MESSAGE_MAX_LENGTH = _model_max_length(BandInterest, 'message')
