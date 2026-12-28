import json

from django import forms
from django.contrib.auth.forms import (
    AuthenticationForm,
    PasswordResetForm,
    SetPasswordForm,
    SetPasswordMixin,
    UserCreationForm,
    UsernameField,
)
from django.contrib.auth.models import User
from django.contrib.auth.validators import UnicodeUsernameValidator
from django.utils import timezone

from gigs.models import Band, BandInterest, Listing, Musician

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

TOO_LONG_MESSAGE = 'This has %(show_value)d characters. Up to %(limit_value)d fit.'
PICTURE_MAX_MEGABYTES = 5
PICTURE_TOO_LARGE = f'This file is too large. Choose one of up to {PICTURE_MAX_MEGABYTES} MB.'
PICTURE_UNREADABLE = 'This file cannot be read as a picture. Choose a JPG, PNG, GIF or WebP file.'
LINK_EXAMPLE = 'A link starts with https:// or http://, for example https://www.youtube.com/watch?v=...'
AGE_MESSAGE = 'Enter an age between 0 and 150.'


def is_web_link(address):
    """Whether a page may show this address as a link."""
    return address.lower().startswith(('http://', 'https://'))


class AboutField(forms.CharField):
    """A text of several lines. A browser sends each line break as two characters, which counts as one here."""
    widget = forms.Textarea(attrs={'rows': 6})

    def to_python(self, value):
        return (super().to_python(value) or '').replace('\r\n', '\n')

    def widget_attrs(self, widget):
        return {name: value for name, value in super().widget_attrs(widget).items() if name != 'maxlength'}


class PictureField(forms.ImageField):
    widget = forms.FileInput(attrs={
        'accept': 'image/jpeg,image/png,image/gif,image/webp',
        'data-max-size': PICTURE_MAX_MEGABYTES * 1024 * 1024,
        'data-too-large': PICTURE_TOO_LARGE, 'data-unreadable': PICTURE_UNREADABLE,
    })
    default_error_messages = {
        'too_large': PICTURE_TOO_LARGE, 'invalid_image': PICTURE_UNREADABLE, 'invalid_extension': PICTURE_UNREADABLE,
    }

    def to_python(self, data):
        if data and data.size > PICTURE_MAX_MEGABYTES * 1024 * 1024:
            raise forms.ValidationError(self.error_messages['too_large'], code='too_large')
        return super().to_python(data)


class AccountEditForm(FormFieldMixin, forms.Form):
    """Account details shared by musicians and bands."""
    username = UsernameField(max_length=150, validators=[UnicodeUsernameValidator()])
    firstname = forms.CharField(
        max_length=150, required=False, widget=forms.TextInput(attrs={'autocomplete': 'given-name'}))
    surname = forms.CharField(
        max_length=150, required=False, widget=forms.TextInput(attrs={'autocomplete': 'family-name'}))

    labels = {'firstname': 'First name'}
    hints = {'username': 'You sign in with it.'}
    required_messages = {'username': 'Enter a username.'}

    def __init__(self, *args, user, **kwargs):
        super().__init__(*args, **kwargs)
        self.user = user

    def clean_username(self):
        username = self.cleaned_data['username']
        if User.objects.exclude(pk=self.user.pk).filter(username=username).exists():
            raise forms.ValidationError('That username is already taken.', code='username_taken')
        return username


class MusicianEditForm(FormFieldMixin, forms.Form):
    about = AboutField(
        max_length=_model_max_length(Musician, 'bio'), error_messages={'max_length': TOO_LONG_MESSAGE})
    instruments = forms.CharField(max_length=_model_max_length(Musician, 'instruments'), widget=forms.Select)
    age = forms.IntegerField(
        required=False, min_value=0, max_value=150, widget=forms.TextInput(attrs={'inputmode': 'numeric'}),
        error_messages={'min_value': AGE_MESSAGE, 'max_value': AGE_MESSAGE})
    profile_picture = PictureField(required=False)
    media_links = forms.Field(required=False, widget=forms.URLInput(attrs={
        'autocomplete': 'off', 'data-wrong': f'This is not a web link. {LINK_EXAMPLE}'}))
    delete_media = forms.Field(required=False)

    labels = {
        'about': 'About you', 'instruments': 'Instrument', 'profile_picture': 'Picture', 'media_links': 'Add a link',
    }
    hints = {
        'about': f'Up to {_model_max_length(Musician, "bio")} characters.', 'age': 'You can leave this empty.',
        'profile_picture': f'Up to {PICTURE_MAX_MEGABYTES} MB.',
        'media_links': 'A page with your music, such as YouTube, Spotify or SoundCloud.',
    }
    required_messages = {'about': 'Write a few words about yourself.', 'instruments': 'Choose an instrument.'}

    def __init__(self, *args, instruments=(), **kwargs):
        super().__init__(*args, **kwargs)
        self.fields['instruments'].widget.choices = [('', 'Choose one'), *instruments]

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
                links.append(self._web_link(url_field, item))
        return links

    @staticmethod
    def _web_link(url_field, item):
        try:
            link = url_field.clean(item)
        except forms.ValidationError:
            link = ''
        if not is_web_link(link):
            raise forms.ValidationError(f'{item} is not a web link. {LINK_EXAMPLE}', code='invalid')
        return link

    def clean_delete_media(self):
        ids = []
        for item in self._json_list(self.cleaned_data.get('delete_media'), 'delete_media'):
            # The page may include placeholder ids such as "pending-1" for links not yet saved.
            if isinstance(item, int) and not isinstance(item, bool):
                ids.append(item)
            elif isinstance(item, str) and item.isascii() and item.isdigit():
                ids.append(int(item))
        return ids


class BandEditForm(FormFieldMixin, forms.Form):
    # Blank means "leave the saved name unchanged", as before.
    band_name = forms.CharField(max_length=BAND_NAME_MAX_LENGTH, required=False, widget=forms.TextInput(attrs={
        'autocomplete': 'organization', 'data-required': BAND_NAME_MESSAGE}))
    about = AboutField(max_length=_model_max_length(Band, 'bio'), error_messages={'max_length': TOO_LONG_MESSAGE})
    profile_picture = PictureField(required=False)

    labels = {'band_name': 'Band or venue name', 'about': 'About the band', 'profile_picture': 'Picture'}
    hints = {
        'about': f'Up to {_model_max_length(Band, "bio")} characters.',
        'profile_picture': f'Up to {PICTURE_MAX_MEGABYTES} MB.',
    }
    required_messages = {'about': 'Write a few words about the band.'}


# ==========================================
# --- JSON ENDPOINT FORMS ---
# ==========================================

class ListingCreateForm(FormFieldMixin, forms.Form):
    """
    The form of the page Post a gig, and the check of the JSON it sends to create_gig_listing.
    A gig is stored with one location, "Venue, City", because the gig list reads the city from its end.
    """
    title = forms.CharField(
        max_length=_model_max_length(Listing, 'title'), error_messages={'max_length': TOO_LONG_MESSAGE},
        widget=forms.TextInput(attrs={'autocomplete': 'off'}))
    req_instruments = forms.ChoiceField()
    date = forms.DateField(
        input_formats=['%Y-%m-%d'], widget=forms.DateInput(format='%Y-%m-%d', attrs={'type': 'date'}))
    venue = forms.CharField(widget=forms.TextInput(attrs={'autocomplete': 'off'}))
    city = forms.CharField(widget=forms.TextInput(attrs={'autocomplete': 'off'}))
    description = forms.CharField(
        max_length=_model_max_length(Listing, 'description'), error_messages={'max_length': TOO_LONG_MESSAGE},
        widget=forms.Textarea(attrs={'rows': 5}))
    is_urgent = forms.BooleanField(required=False)

    labels = {'req_instruments': 'Instrument', 'date': 'Apply by', 'is_urgent': 'Mark as urgent'}
    hints = {
        'title': f'Up to {_model_max_length(Listing, "title")} characters.',
        'description': f'Up to {_model_max_length(Listing, "description")} characters.',
    }
    required_messages = {
        'title': 'Give the gig a title.', 'req_instruments': 'Choose an instrument.', 'date': 'Choose a date.',
        'venue': 'Add the venue.', 'city': 'Add the city.', 'description': 'Say what you need.',
    }

    def __init__(self, *args, instruments, **kwargs):
        super().__init__(*args, **kwargs)
        self.fields['req_instruments'].choices = [('', 'Choose one'), *instruments]
        self.fields['req_instruments'].error_messages['invalid_choice'] = self.required_messages['req_instruments']
        self.fields['date'].widget.attrs['min'] = timezone.localdate().isoformat()
        self.fields['date'].error_messages['invalid'] = 'Choose a valid date.'
        del self.fields['description'].widget.attrs['maxlength']

    def clean_date(self):
        date = self.cleaned_data['date']
        if date < timezone.localdate():
            raise forms.ValidationError('Choose today or later.', code='past_date')
        return date

    def clean_city(self):
        city = self.cleaned_data['city']
        if ',' in city or any(character.isdigit() for character in city):
            raise forms.ValidationError('Write only the city, without commas or numbers.', code='not_a_city')
        return city

    def clean(self):
        super().clean()
        if 'venue' in self.cleaned_data and 'city' in self.cleaned_data:
            location = f'{self.cleaned_data["venue"]}, {self.cleaned_data["city"]}'
            self.cleaned_data['location'] = location
            too_long = len(location) - _model_max_length(Listing, 'location')
            if too_long > 0:
                self.add_error('venue', forms.ValidationError(
                    f'Venue and city are too long together. Take out at least {too_long} '
                    f'character{"" if too_long == 1 else "s"}.', code='max_length'))
        return self.cleaned_data


class InterestMessageForm(forms.Form):
    """Validates a band's reach-out message (capped at the model's max_length)."""
    message = forms.CharField(max_length=_model_max_length(BandInterest, 'message'))


INTEREST_MESSAGE_MAX_LENGTH = _model_max_length(BandInterest, 'message')
